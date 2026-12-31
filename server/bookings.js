/* The life of a booking: hold the room, confirm it, let it go, cancel it. */
const crypto = require('crypto');
const { ROOMS } = require('../public/js/resort.js');
const Rules = require('../public/js/rules.js');
const { trusted, Night, Booking, RoomSetting } = require('./models');

const HOLD_MINUTES = 15;
const problem = (status, message) => Object.assign(new Error(message), { status });

/* ---------- Rooms: the file plus any change made by the admin ---------- */
async function liveRooms() {
  const changes = new Map((await RoomSetting.find().lean()).map((r) => [r._id, r]));
  return ROOMS.map((room) => {
    const c = changes.get(room.id) || {};
    return { ...room, price: c.price ?? room.price, count: c.count ?? room.count, closed: Boolean(c.closed) };
  });
}
const nightId = (room, key) => `${room}|${key}`;

/* ---------- Holding nights ----------
   MongoDB does "check there is space" and "add one" in a single step.
   So when two guests want the last room at the same moment, only one can get it. */
async function takeNight(room, key, rooms) {
  const space = Rules.freeOn(room, key);
  if (space < rooms) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await Night.updateOne(
        { _id: nightId(room.id, key), booked: trusted({ $lte: space - rooms }) },
        { $inc: { booked: rooms }, $setOnInsert: { room: room.id, date: key } },
        { upsert: true },
      );
      return true;
    } catch (e) {
      // 11000 means the record exists but did not match, so it is full, or it was made a moment ago. Try once more.
      if (e.code !== 11000) throw e;
    }
  }
  return false;
}
const giveBack = (roomId, keys, rooms) =>
  Promise.all(keys.map((key) => Night.updateOne({ _id: nightId(roomId, key) }, { $inc: { booked: -rooms } })));

async function takeNights(room, stay) {
  const taken = [];
  for (const key of Rules.nightsOf(stay)) {
    if (await takeNight(room, key, stay.rooms)) taken.push(key);
    else {
      await giveBack(room.id, taken, stay.rooms);
      return key;
    } // the night that is full
  }
  return null;
}
const stayOf = (b) => ({ in: b.in, out: b.out, adults: b.adults, kids: b.kids, rooms: b.rooms });
const releaseRoom = (b) => giveBack(b.room, Rules.nightsOf(stayOf(b)), b.rooms);

/* Moves a booking from one status to another, but only if it is still in the first one.
   Whoever gets the booking back is the only one who may do the next step. */
const move = (b, from, set) => Booking.findOneAndUpdate({ _id: b._id, status: from }, { $set: set }, { returnDocument: 'after' });

/* ---------- The life of a booking ---------- */

// Codes are easy to read out: no 0, O, 1 or I.
const newCode = () => 'CE' + Array.from(crypto.randomBytes(7), (n) => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[n % 32]).join('');

async function createBooking({ stay, roomId, extras, guest, pay, user, seen }, payments) {
  await expireOld(payments);
  const room = (await liveRooms()).find((r) => r.id === roomId);
  if (!room) throw problem(400, 'Choose a room.');
  const answer = Rules.check(room, stay);
  if (answer.code === 'closed') throw problem(409, 'This room is not taking bookings right now. Please choose another.');
  if (!answer.ok && answer.code !== 'full') throw problem(400, 'This room does not suit your group. Change the guests or rooms.');
  if (pay === 'now' && !payments.ready) throw problem(503, 'Online payment is not set up yet. Choose to pay at the resort.');

  // The price is worked out here. The total the guest saw is only compared with it, never charged.
  const price = Rules.price(room, stay, extras);
  if (seen !== price.total)
    throw problem(409, `The price has changed to ₹${price.total.toLocaleString('en-IN')}. Please check it and try again.`);

  const full = answer.ok ? await takeNights(room, stay) : answer.night;
  if (full) throw problem(409, 'Someone just took the last one. This room is now full for part of your stay.');

  const booking = new Booking({
    code: newCode(),
    user: user?._id,
    guest,
    room: room.id,
    roomName: room.name,
    ...stay,
    pay,
    price,
    status: pay === 'now' ? 'held' : 'confirmed',
    holdUntil: pay === 'now' ? new Date(Date.now() + HOLD_MINUTES * 6e4) : undefined,
  });
  try {
    await booking.save();
  } catch (e) {
    await releaseRoom(booking);
    throw e;
  }
  if (pay !== 'now') return booking;

  // Saved before Razorpay is asked, so if the server stops right here the room is still let go after 15 minutes.
  try {
    booking.payment = { orderId: (await payments.createOrder(booking)).id, status: 'waiting' };
    return await booking.save();
  } catch (e) {
    await letGo(booking);
    console.error('Booking failed:', e.error?.description || e.message);
    throw problem(502, 'We could not start the payment. Please try again.');
  }
}

/* Called by the browser after payment and by Razorpay's webhook. Often both, so it is safe to run twice. */
async function confirmPaid(booking, paymentId, payments) {
  if (booking.status === 'confirmed') return booking;
  let taken;
  try {
    taken = await payments.settle(booking, paymentId);
  } catch (e) {
    if (e.status) throw e;
    console.error('Payment check failed for', booking.code, e.error?.description || e.message);
    throw problem(502, 'We could not check the payment with Razorpay yet. Your booking will update by itself.');
  }
  if (!taken) {
    const now = await Booking.findById(booking._id);
    if (now.payment.status !== 'waiting') return now; // already dealt with, for example paid late and sent back
    throw problem(402, 'The payment has not gone through.');
  }
  const paid = { 'payment.paymentId': paymentId, 'payment.status': 'paid' };

  const confirmed = await move(booking, 'held', { status: 'confirmed', ...paid });
  if (confirmed) return confirmed;

  // Paid after the hold ran out. Take the room again if it is still free, or return the money.
  // 'waiting' lets only the first notice through, so money that went back is never counted as paid again.
  const late = await Booking.findOneAndUpdate(
    { _id: booking._id, status: 'expired', 'payment.status': 'waiting' },
    { $set: { status: 'late', ...paid } },
    { returnDocument: 'after' },
  );
  if (!late) return Booking.findById(booking._id);
  const room = (await liveRooms()).find((r) => r.id === late.room);
  if (!(await takeNights(room, stayOf(late)))) return move(late, 'late', { status: 'confirmed' });
  return refund(await move(late, 'late', { status: 'expired' }), payments);
}

async function refund(booking, payments) {
  // Marked first, so a second click cannot send the money back twice.
  const mine = await Booking.findOneAndUpdate(
    { _id: booking._id, 'payment.status': trusted({ $in: ['paid', 'refund-due'] }) },
    { $set: { 'payment.status': 'refunding' } },
  );
  if (!mine) return Booking.findById(booking._id);
  let set;
  try {
    set = { 'payment.refundId': (await payments.refund(booking)).id, 'payment.status': 'refunded' };
  } catch (e) {
    console.error('Refund failed for', booking.code, e.error?.description || e.message);
    set = { 'payment.status': 'refund-due' };
  }
  return Booking.findByIdAndUpdate(booking._id, { $set: set }, { returnDocument: 'after' });
}

async function letGo(booking) {
  const gone = await move(booking, 'held', { status: 'expired' });
  if (gone) await releaseRoom(gone);
  return gone || Booking.findById(booking._id);
}

/* Ends a hold. If the guest did pay and we were never told, for example because the internet dropped, the room is theirs. */
async function endHold(booking, payments) {
  const paymentId = booking.payment?.orderId && (await payments?.paidFor(booking.payment.orderId));
  if (paymentId) {
    try {
      return await confirmPaid(booking, paymentId, payments);
    } catch (e) {
      console.error('Payment found but not accepted for', booking.code, e.message);
    }
  }
  return letGo(booking);
}
async function expireOld(payments) {
  for (const b of await Booking.find({ status: 'held', holdUntil: trusted({ $lt: new Date() }) })) await endHold(b, payments);
}

async function cancelBooking(booking, payments, { byResort = false } = {}) {
  if (booking.status !== 'confirmed') throw problem(409, 'This booking is not active.');
  if (!byResort && !Rules.canCancel(booking.in))
    throw problem(409, 'Free cancellation has ended for this stay. Please contact the resort.');
  const cancelled = await move(booking, 'confirmed', { status: 'cancelled' });
  if (!cancelled) return Booking.findById(booking._id);
  await releaseRoom(cancelled);
  return refund(cancelled, payments);
}

/* What the browser is allowed to see */
const publicBooking = (b) => ({
  code: b.code,
  room: b.room,
  roomName: b.roomName,
  stay: stayOf(b),
  guest: b.guest,
  price: b.price,
  pay: b.pay,
  status: b.status,
  payment: b.payment?.status || 'none',
  orderId: b.status === 'held' ? b.payment.orderId : undefined,
  holdUntil: b.status === 'held' ? b.holdUntil : undefined,
  canCancel: b.status === 'confirmed' && Rules.canCancel(b.in),
});

module.exports = { problem, liveRooms, createBooking, confirmPaid, endHold, expireOld, cancelBooking, refund, publicBooking };
