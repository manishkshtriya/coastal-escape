/* Server tests. They use a real MongoDB and a pretend Razorpay, so no money or internet is needed.
   Run:  npm test   (set TEST_MONGODB_URI if your MongoDB is somewhere else) */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { createApp } = require('../server/app');
const { sign } = require('../server/payments');
const { expireOld } = require('../server/bookings');
const { User, Booking, Night } = require('../server/models');
const Rules = require('../public/js/rules.js');

const SECRET = 'test-secret',
  HOOK = 'hook-secret';
const paid = new Map();
let refunds = [],
  breakRefund = false,
  breakOrder = false,
  n = 0;
const client = {
  orders: {
    create: async (o) => {
      if (breakOrder) throw { error: { description: 'Razorpay is down' } };
      return { id: 'order_' + ++n, ...o };
    },
    fetchPayments: async (id) => ({ items: [...paid.values()].filter((p) => p.order_id === id) }),
  },
  payments: {
    fetch: async (id) => paid.get(id) ?? Promise.reject({ statusCode: 400, error: { description: 'no such payment' } }),
    capture: async (id) => Object.assign(paid.get(id), { status: 'captured' }),
    refund: async (id, o) => {
      if (breakRefund) throw { error: { description: 'bank is down' } };
      refunds.push([id, o.amount]);
      return { id: 'rfnd_' + id };
    },
  },
};
let server, base;
const start = async (razorpay) => {
  const s = createApp({ razorpay, jwtSecret: 'x'.repeat(32), maxTries: 1e4 }).listen(0);
  await new Promise((r) => s.on('listening', r));
  return s;
};
async function call(path, body, { cookie, method = body ? 'POST' : 'GET', headers = {}, root = base } = {}) {
  const res = await fetch(root + '/api' + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body && (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  return {
    status: res.status,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    raw: res.headers,
    ...(await res.json().catch(() => ({}))),
  };
}
// A Monday at least three weeks away, outside the busy season and with boats running.
const monday = (() => {
  let d = Rules.addDays(Rules.fromKey(Rules.today()), 21);
  while (d.getDay() !== 1 || ![1, 2, 3, 9, 10].includes(d.getMonth())) d = Rules.addDays(d, 1);
  return d;
})();
const key = (days) => Rules.toKey(Rules.addDays(monday, days));
const stay = (extra = {}) => ({ in: key(0), out: key(2), adults: 2, kids: 0, rooms: 1, ...extra });
const guest = { name: 'Asha Rao', email: 'asha@example.com', phone: '98450 12345' };
const book = (extra = {}, o) =>
  call('/bookings', { room: 'pool-villa', stay: stay(), extras: [], pay: 'now', guest, total: 64000, ...extra }, o);
const pay = (b, over = {}) => {
  const id = 'pay_' + ++n;
  paid.set(id, { id, order_id: b.orderId, amount: b.price.total * 100, currency: 'INR', status: 'captured', ...over });
  return id;
};
const verify = (b, id, signature = sign(`${b.orderId}|${id}`, SECRET)) =>
  call('/payments/verify', { razorpay_order_id: b.orderId, razorpay_payment_id: id, razorpay_signature: signature });
const bookedOn = async (room, k) => (await Night.findById(`${room}|${k}`))?.booked || 0;

before(async () => {
  await mongoose.connect(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/coastal-escape-test');
  server = await start({ client, keyId: 'rzp_test_x', keySecret: SECRET, webhookSecret: HOOK });
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  refunds = [];
  breakRefund = false;
});
after(async () => {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('pay now: hold, pay, confirm', async () => {
  const r = await book();
  assert.equal(r.status, 201);
  assert.equal(r.booking.status, 'held');
  assert.equal(r.checkout.amount, 6400000);
  assert.equal(r.booking.guest.phone, '+919845012345');
  assert.equal(await bookedOn('pool-villa', key(0)), 1);
  assert.equal(await bookedOn('pool-villa', key(2)), 0, 'the check-out night stays free');
  const v = await verify(r.booking, pay(r.booking));
  assert.equal(v.booking.status, 'confirmed');
  assert.equal(v.booking.payment, 'paid');
});
test('an authorised payment is captured first', async () => {
  const { booking } = await book();
  assert.equal((await verify(booking, pay(booking, { status: 'authorized' }))).booking.status, 'confirmed');
});

test('fake or wrong payments are refused', async () => {
  const { booking } = await book();
  assert.equal((await verify(booking, pay(booking), 'f'.repeat(64))).status, 400, 'wrong signature');
  assert.equal((await verify(booking, pay(booking, { amount: 100 }))).status, 400, 'one rupee payment');
  assert.equal((await verify(booking, pay(booking, { order_id: 'order_other' }))).status, 400, 'payment for another order');
  assert.equal((await verify(booking, pay(booking, { status: 'failed' }))).status, 402, 'failed payment');
  assert.equal((await Booking.findOne()).status, 'held');
});
test('the browser cannot choose the price', async () => {
  const r = await book({ total: 1 });
  assert.equal(r.status, 409);
  assert.match(r.error, /₹64,000/);
  assert.equal(await Booking.countDocuments(), 0);
  assert.equal(await bookedOn('pool-villa', key(0)), 0);
});
test('price: 3 nights take 10% off and add-ons count people', async () => {
  const r = await book({ room: 'garden-room', stay: stay({ out: key(3) }), extras: ['island', 'nonsense'], total: 28050 });
  assert.equal(r.booking.price.off, 2850);
  assert.equal(r.booking.price.total, 28050);
  assert.deepEqual(
    r.booking.price.extras.map((x) => x.id),
    ['island'],
  );
});

test('twenty guests want two villas at the same moment', async () => {
  const all = await Promise.all(Array.from({ length: 20 }, () => book({ pay: 'resort' })));
  assert.equal(all.filter((r) => r.status === 201).length, 2);
  assert.equal(all.filter((r) => r.status === 409).length, 18);
  assert.equal(await bookedOn('pool-villa', key(0)), 2);
  assert.equal(await bookedOn('pool-villa', key(1)), 2);
});
test('a full middle night gives the other nights back', async () => {
  await book({ pay: 'resort', stay: stay({ in: key(1), out: key(2), rooms: 2 }), total: 64000 });
  assert.equal((await book({ pay: 'resort', stay: stay({ out: key(3) }), total: 86400 })).status, 409);
  assert.equal(await bookedOn('pool-villa', key(0)), 0);
});
test('unpaid rooms are let go after the hold', async () => {
  const { booking } = await book();
  await Booking.updateOne({}, { holdUntil: new Date(0) });
  await Promise.all([expireOld(), expireOld(), expireOld()]);
  assert.equal((await Booking.findOne()).status, 'expired');
  assert.equal(await bookedOn('pool-villa', key(0)), 0, 'given back once, not three times');
  const v = await verify(booking, pay(booking));
  assert.equal(v.booking.status, 'confirmed', 'paid late, room still free');
  assert.equal(await bookedOn('pool-villa', key(0)), 1);
});
test('paid late and the room has gone: money goes back', async () => {
  const { booking } = await book();
  await Booking.updateOne({}, { holdUntil: new Date(0) });
  await expireOld();
  await book({ pay: 'resort', stay: stay({ rooms: 2 }), total: 128000 });
  const v = await verify(booking, pay(booking));
  assert.equal(v.booking.status, 'expired');
  assert.equal(v.booking.payment, 'refunded');
  assert.equal(refunds[0][1], 6400000);
});
test('a guest can let a held room go', async () => {
  const { booking } = await book();
  assert.equal((await call('/bookings/release', { code: booking.code, orderId: 'order_guess' })).status, 404);
  assert.equal((await call('/bookings/release', { code: booking.code, orderId: booking.orderId })).booking.status, 'expired');
  assert.equal(await bookedOn('pool-villa', key(0)), 0);
});

test('webhook confirms a booking, checks its signature and ignores repeats', async () => {
  const { booking } = await book(),
    id = pay(booking);
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id, order_id: booking.orderId } } } });
  const hook = (signature) =>
    call('/payments/webhook', body, { headers: { 'x-razorpay-signature': signature, 'x-razorpay-event-id': 'evt_1' } });
  assert.equal((await hook('bad')).status, 400);
  assert.equal((await Booking.findOne()).status, 'held');
  assert.equal((await hook(sign(body, HOOK))).status, 200);
  assert.equal((await hook(sign(body, HOOK))).status, 200);
  assert.equal((await Booking.findOne()).status, 'confirmed');
  const both = await Promise.all([verify(booking, id), hook(sign(body, HOOK)), verify(booking, id)]);
  assert.ok(both.every((r) => r.status === 200));
  assert.equal(await bookedOn('pool-villa', key(0)), 1);
});

test('cancel: room and money go back once', async () => {
  const { booking } = await book();
  await verify(booking, pay(booking));
  assert.equal((await call('/bookings/cancel', { code: booking.code, email: 'someone@else.com' })).status, 404);
  const c = await Promise.all([1, 2, 3].map(() => call('/bookings/cancel', { code: booking.code, email: guest.email })));
  assert.ok(c.some((r) => r.booking?.payment === 'refunded'));
  assert.equal(refunds.length, 1);
  assert.equal(await bookedOn('pool-villa', key(0)), 0);
});
test('cancel is refused after the deadline', async () => {
  const { booking } = await book({ pay: 'resort' });
  await Booking.updateOne({}, { in: Rules.toKey(Rules.addDays(Rules.fromKey(Rules.today()), 1)) });
  assert.equal((await call('/bookings/cancel', { code: booking.code, email: guest.email })).status, 409);
});

test('accounts, my stays and admin', async () => {
  const a = await call('/auth/signup', { name: 'Asha', email: 'Asha@Example.com', password: 'longenough' });
  assert.equal(a.user.email, 'asha@example.com');
  assert.match(a.raw.get('set-cookie'), /HttpOnly.*SameSite=Strict/i);
  assert.equal((await call('/auth/signup', { name: 'B', email: 'asha@example.com', password: 'longenough' })).status, 409);
  assert.equal((await call('/auth/login', { email: 'asha@example.com', password: 'wrong-one' })).status, 401);
  assert.equal((await call('/auth/login', { email: { $gt: '' }, password: { $gt: '' } })).status, 400);
  assert.ok(!(await User.findOne()).password.includes('longenough'));
  const cookie = (await call('/auth/login', { email: 'asha@example.com', password: 'longenough' })).cookie;
  await book({ pay: 'resort' }, { cookie });
  await book({ pay: 'resort' });
  assert.equal((await call('/my/bookings', null, { cookie })).bookings.length, 1, 'only their own');
  assert.equal((await call('/my/bookings')).status, 401);
  assert.equal((await call('/admin/bookings', null, { cookie })).status, 403);
  assert.equal((await call('/admin/bookings')).status, 401);
  await User.updateOne({}, { role: 'admin' });
  assert.equal((await call('/admin/bookings', null, { cookie })).bookings.length, 2);
  const room = (price, count, closed = false) =>
    call('/admin/rooms/pool-villa', { price, count, closed }, { cookie, method: 'PATCH' });
  assert.equal((await room(-5, 2)).status, 400);
  await room(40000, 3);
  assert.equal((await call('/resort')).rooms.find((r) => r.id === 'pool-villa').price, 40000);
  assert.equal((await book({ pay: 'resort' })).status, 409, 'old price');
  assert.equal((await book({ pay: 'resort', total: 80000 })).status, 201);
  await room(40000, 3, true);
  assert.equal((await book({ total: 80000 })).status, 409, 'closed room');
  assert.equal((await call('/admin/overview', null, { cookie })).numbers.toCollect, 64000 * 2 + 80000);
});
test('paid, but we were never told: the guest still gets the room when the hold ends', async () => {
  const { booking } = await book();
  pay(booking);
  await Booking.updateOne({ code: booking.code }, { holdUntil: new Date(Date.now() - 1000) });
  await call('/resort'); // anyone opening the site ends old holds
  const now = await Booking.findOne({ code: booking.code });
  assert.equal(now.status, 'confirmed');
  assert.equal(now.payment.status, 'paid');
  assert.equal(await bookedOn('pool-villa', key(0)), 1);
});
test('letting a room go after paying keeps the booking', async () => {
  const { booking } = await book();
  pay(booking);
  const answer = await call('/bookings/release', { code: booking.code, orderId: booking.orderId });
  assert.equal(answer.booking.status, 'confirmed');
});
test('if Razorpay cannot start the payment, the room is free again', async () => {
  breakOrder = true;
  assert.equal((await book()).status, 502);
  breakOrder = false;
  assert.equal(await bookedOn('pool-villa', key(0)), 0);
  assert.equal(await Booking.countDocuments({ status: 'held' }), 0);
});
test('a shared link shows a picture with a full address', async () => {
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /property="og:image" content="http:\/\/[^"]+\/images\/share\.jpg"/);
});
test('a failed refund is kept for the admin to retry', async () => {
  const cookie = (await call('/auth/signup', { name: 'A', email: 'a@b.co', password: 'longenough' })).cookie;
  await User.updateOne({}, { role: 'admin' });
  const { booking } = await book();
  await verify(booking, pay(booking));
  breakRefund = true;
  assert.equal((await call(`/admin/bookings/${booking.code}/cancel`, {}, { cookie })).booking.payment, 'refund-due');
  breakRefund = false;
  assert.equal((await call(`/admin/bookings/${booking.code}/refund`, {}, { cookie })).booking.payment, 'refunded');
  assert.equal((await call(`/admin/bookings/${booking.code}/refund`, {}, { cookie })).status, 409);
  assert.equal(refunds.length, 1);
});

test('bad input is refused', async () => {
  for (const bad of [
    { stay: stay({ in: '2020-01-01' }) },
    { stay: stay({ out: key(0) }) },
    { stay: stay({ out: key(60) }) },
    { stay: stay({ in: '2027-02-30' }) },
    { stay: stay({ adults: 0 }) },
    { stay: stay({ adults: 1.5 }) },
    { stay: stay({ rooms: 99 }) },
    { stay: stay({ adults: 6 }) },
    { stay: null },
    { room: 'castle' },
    { room: { $ne: '' } },
    { guest: { ...guest, email: 'nope' } },
    { guest: { ...guest, phone: '123' } },
    { guest: null },
  ])
    assert.equal((await book(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await call('/bookings', '{broken')).status, 400);
  assert.equal((await call('/nothing')).status, 404);
  assert.equal(await Booking.countDocuments(), 0);
});
test('without Razorpay keys, guests can still pay at the resort', async () => {
  const s = await start({}),
    root = `http://127.0.0.1:${s.address().port}`;
  assert.equal((await call('/resort', null, { root })).payments, false);
  assert.equal((await book({}, { root })).status, 503);
  assert.equal((await book({ pay: 'resort' }, { root })).booking.status, 'confirmed');
  assert.equal((await call('/payments/verify', {}, { root })).status, 400);
  assert.equal((await call('/payments/webhook', '{}', { root })).status, 400);
  s.close();
});
test('the website is served in live mode with safety headers', async () => {
  const page = await fetch(base + '/'),
    csp = page.headers.get('content-security-policy');
  assert.equal(page.status, 200);
  assert.match(csp, /checkout\.razorpay\.com/);
  assert.match(csp, /sha256-/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.match(await (await fetch(base + '/js/config.js')).text(), /LIVE = true/);
  for (const f of ['/.env', '/server/index.js', '/package.json', '/../.env.example'])
    assert.equal((await fetch(base + f)).status, 404, f);
});
