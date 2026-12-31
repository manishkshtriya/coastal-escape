/* The admin page. The server checks on every request that you really are an admin. Hiding things here is only for tidiness. */
const $ = (id) => document.getElementById(id);
const rupees = (n) => '₹' + n.toLocaleString('en-IN');
const safe = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // guests type these words, so never trust them as HTML
const day = (key) => new Date(key + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}
async function tryIt(button, work) {
  $('error').textContent = '';
  if (button) button.disabled = true;
  try {
    await work();
  } catch (e) {
    $('error').textContent = e.message;
    $('error').scrollIntoView({ block: 'center' });
  }
  if (button) button.disabled = false;
}

const STATUS = {
  held: 'Waiting for payment',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Not completed',
  late: 'Being checked',
};
const MONEY = { paid: 'Paid (test)', refunded: 'Refunded', refunding: 'Refund being sent', 'refund-due': 'Refund failed' };

const bookingRow = (b) => `<tr>
  <td><b>${b.code}</b></td>
  <td>${safe(b.guest.name)}<small>${safe(b.guest.email)}</small><small>${safe(b.guest.phone)}</small></td>
  <td>${safe(b.roomName)}<small>${b.stay.rooms} ${b.stay.rooms === 1 ? 'room' : 'rooms'}, ${b.stay.adults + b.stay.kids} guests</small></td>
  <td>${day(b.stay.in)}<small>to ${day(b.stay.out)}</small></td>
  <td>${rupees(b.price.total)}<small>${b.pay === 'now' ? 'Online' : 'At the resort'}</small></td>
  <td>${STATUS[b.status]}${MONEY[b.payment] ? `<small>${MONEY[b.payment]}</small>` : ''}</td>
  <td>${b.payment === 'refund-due' ? `<button class="link" type="button" data-do="refund" data-code="${b.code}">Retry refund</button>` : b.status === 'confirmed' ? `<button class="link" type="button" data-do="cancel" data-code="${b.code}" data-paid="${b.payment === 'paid'}">Cancel</button>` : ''}</td></tr>`;

const roomRow = (r) => `<li><form data-room="${r.id}"><h3>${r.name}</h3>
  <div><label for="p-${r.id}">Price a night, ₹</label><input id="p-${r.id}" name="price" type="number" min="500" max="500000" step="1" value="${r.price}" required></div>
  <div><label for="c-${r.id}">Rooms of this kind</label><input id="c-${r.id}" name="count" type="number" min="0" max="200" step="1" value="${r.count}" required></div>
  <label class="tick"><input name="closed" type="checkbox" ${r.closed ? 'checked' : ''}><span>Stop bookings</span></label>
  <button class="btn" type="submit" aria-label="Save ${r.name}">Save</button></form></li>`;

async function loadBookings() {
  const { bookings } = await api('/admin/bookings?status=' + $('status').value);
  $('bookings').innerHTML = bookings.map(bookingRow).join('');
  $('empty').hidden = bookings.length > 0;
}

async function load() {
  const [{ rooms, numbers: n }] = await Promise.all([api('/admin/overview'), loadBookings()]);
  $('numbers').innerHTML = [
    ['Stays to come', n.upcoming],
    ['Arriving today', n.arriving],
    ['Paid online (test)', rupees(n.paid)],
    ['To collect at the resort', rupees(n.toCollect)],
    ['Refunds to retry', n.refundsDue],
  ]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
    .join('');
  $('rooms').innerHTML = rooms.map(roomRow).join('');
}

async function open() {
  const { user } = await api('/resort').catch((e) => {
    throw e.status === 404 || e.status === undefined
      ? new Error('This page needs the server. Start it with "npm start" and open the address it shows.')
      : e;
  });
  $('login').hidden = Boolean(user);
  $('logout').hidden = !user;
  $('desk').hidden = !user?.admin;
  $('who').textContent = user ? user.name : '';
  if (user && !user.admin) $('error').textContent = 'This account is not an admin.';
  if (user?.admin) await load();
}

$('login').addEventListener('submit', (e) => {
  e.preventDefault();
  tryIt(e.submitter, async () => {
    await api('/auth/login', { method: 'POST', body: { email: $('email').value, password: $('password').value } });
    await open();
  });
});
$('logout').addEventListener('click', (e) =>
  tryIt(e.target, async () => {
    await api('/auth/logout', { method: 'POST', body: {} });
    location.reload();
  }),
);
$('status').addEventListener('change', () => tryIt(null, loadBookings)); // only the bookings, so a price you are typing stays
$('bookings').addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (b.dataset.do === 'cancel' && !b.dataset.sure) {
    b.dataset.sure = 1;
    b.textContent = b.dataset.paid === 'true' ? 'Sure? Cancel and refund' : 'Sure? Cancel it';
    return;
  } // asks once more before it happens
  tryIt(b, async () => {
    await api(`/admin/bookings/${b.dataset.code}/${b.dataset.do}`, { method: 'POST', body: {} });
    await load();
  });
});
$('rooms').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.elements;
  tryIt(e.submitter, async () => {
    await api('/admin/rooms/' + e.target.dataset.room, {
      method: 'PATCH',
      body: { price: f.price.valueAsNumber, count: f.count.valueAsNumber, closed: f.closed.checked },
    });
    e.submitter.textContent = 'Saved';
    setTimeout(() => {
      e.submitter.textContent = 'Save';
    }, 1500);
  });
});
tryIt(null, open);
