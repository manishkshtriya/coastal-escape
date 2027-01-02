/* Live mode: talks to the server. In the demo (LIVE = false) nothing here runs.
   1 talking to the server, 2 booking and paying, 3 my stays, 4 start */

let me = null; // who is logged in
let held = load(box('sessionStorage'), 'ce-held'); // a room waiting for payment: { booking, checkout }

/* ---------- 1. Talking to the server ---------- */

async function api(path, body) {
  let res;
  try {
    res = await fetch(
      '/api' + path,
      body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    );
  } catch (e) {
    throw new Error('We could not reach the resort. Check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

// Brings in today's prices, real bookings, and who is logged in.
async function refresh() {
  const data = await api('/resort');
  data.rooms.forEach((r) =>
    Object.assign(
      ROOMS.find((x) => x.id === r.id),
      r,
    ),
  );
  booked = data.booked;
  me = data.user;
  $('pay-now').disabled = !data.payments;
  $('pay-hint').textContent = data.payments ? 'Razorpay test payment' : 'Not set up yet';
  if (!data.payments) $('pay-hotel').checked = true;
  if (me) {
    $('g-name').value ||= me.name;
    $('g-email').value ||= me.email;
  }
  update();
  if (page.open) {
    fillRoom(page.room);
    $('page-title').focus({ preventScroll: true });
  } // opened from a link before the real prices came
}

// Turns a button off while its work is running, so nobody books twice by double-clicking.
async function busy(button, work) {
  button.disabled = true;
  try {
    return await work();
  } finally {
    button.disabled = false;
  }
}

/* ---------- 2. Booking and paying ---------- */

const hold = (value) => {
  held = value;
  try {
    value ? save(box('sessionStorage'), 'ce-held', value) : sessionStorage.removeItem('ce-held');
  } catch (e) {}
};
const time = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

const confirmLive = () =>
  busy($('confirm'), async () => {
    $('sheet-error').textContent = '';
    if (sheetStep === 'held')
      return stillHeld().then(
        (yes) => yes && openRazorpay(),
        (e) => {
          $('sheet-error').textContent = e.message;
        },
      );
    const fields = ['g-name', 'g-email', 'g-phone'].map($);
    if (!fields.every((f) => f.reportValidity())) return;
    const total = cost(current, chosen()).total; // the server works it out again and says so if this is old
    try {
      if (held) {
        // one hold at a time: choosing another room lets the first one go
        const { booking: old } = await api('/bookings/release', { code: held.booking.code, orderId: held.booking.orderId });
        if (old.status === 'confirmed') return showDone(old); // it was paid after all
        hold(null);
        $('resume').hidden = true;
      }
      const { booking, checkout } = await api('/bookings', {
        room: current.id,
        stay,
        extras: chosen(),
        pay: $('pay-now').checked ? 'now' : 'resort',
        total,
        guest: { name: fields[0].value, email: fields[1].value, phone: fields[2].value },
      });
      forget();
      refresh().catch(() => {});
      if (!checkout) return showDone(booking);
      hold({ booking, checkout });
      await openRazorpay();
    } catch (e) {
      if (e.status === 409) {
        await refresh().catch(() => {});
        drawSheet();
      }
      $('sheet-error').textContent = e.message;
      if (/mobile|phone/i.test(e.message)) $('g-phone').focus();
    }
  });

function showBooking(b) {
  $('sheet-list').innerHTML =
    `<div class="code"><dt>Booking code</dt><dd>${b.code} <button class="link" type="button" data-copy="${b.code}">Copy code</button></dd></div>` +
    stayRows(b.roomName, b.stay);
  $('sheet-price').innerHTML = priceRows(b.price, b.stay);
  if (!sheet.open) sheet.showModal();
}
function showHeld(error = '') {
  const b = held.booking;
  showBooking(b);
  setSheet('held', {
    title: 'Your room is held',
    note: `Finish paying by ${time(b.holdUntil)} to keep the ${b.roomName}.`,
    confirm: `Pay ${rupees(b.price.total)} (test)`,
    close: 'Let the room go',
    error,
  });
}
// The room may be paid already, or the 15 minutes may be over. Ask before showing "Pay".
async function stillHeld() {
  const { code, guest } = held.booking,
    { booking } = await api('/bookings/find', { code, email: guest.email });
  if (booking.status === 'held') return true;
  if (booking.status === 'confirmed') {
    showDone(booking);
    return false;
  }
  hold(null);
  showBooking(booking);
  setSheet('done', {
    title: 'The hold has ended',
    note: 'The room was not paid for in time, so it was let go. Nothing was charged.',
    close: 'Back to the resort',
  });
  refresh().catch(() => {});
  return false;
}
function showDone(b) {
  $('resume').hidden = true;
  hold(null);
  showBooking(b);
  const paid = b.payment === 'paid' ? 'Your test payment went through.' : 'You chose to pay at the resort.';
  setSheet(
    'done',
    b.status === 'confirmed'
      ? {
          title: 'Your stay is booked',
          note: `${paid} Keep the booking code. With your email, it lets you see or cancel this stay under My stays.`,
          close: 'Back to the resort',
        }
      : {
          title: 'This room was taken',
          note: 'Your payment arrived after the hold ended and the room had gone. The full amount is being sent back.',
          close: 'Back to the resort',
        },
  );
  $('sheet-title').focus();
  refresh().catch(() => {});
}

const loadRazorpay = () =>
  window.Razorpay
    ? Promise.resolve()
    : new Promise((done, fail) => {
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = done;
        s.onerror = () => {
          s.remove();
          fail(new Error('Razorpay could not open. Check your internet and try again.'));
        };
        document.head.append(s);
      });

let paying = false;
async function openRazorpay() {
  const { booking, checkout } = held;
  try {
    await loadRazorpay();
  } catch (e) {
    return showHeld(e.message);
  }
  paying = true;
  sheet.close(); // our popup would sit on top of Razorpay's window
  new window.Razorpay({
    ...checkout,
    timeout: Math.max(30, Math.floor((new Date(booking.holdUntil) - Date.now()) / 1000)), // Razorpay closes when the hold ends
    name: 'Coastal Escape',
    description: `${booking.roomName}, ${plural(booking.price.nights, 'night', 'nights')} (test)`,
    prefill: { name: booking.guest.name, email: booking.guest.email, contact: booking.guest.phone },
    theme: { color: getComputedStyle(root).getPropertyValue('--btn').trim() },
    modal: {
      ondismiss: () => {
        paying = false;
        showHeld('The payment was not finished.');
      },
    },
    handler: async (answer) => {
      paying = false;
      showBooking(booking);
      setSheet('held', { title: 'Checking your payment', note: 'This takes a few seconds.', close: 'Let the room go' });
      sheet.classList.add('wait');
      $('confirm').hidden = $('close').hidden = true;
      try {
        showDone((await api('/payments/verify', answer)).booking);
      } catch (e) {
        hold(null);
        setSheet('done', {
          title: 'We are still checking',
          note: `${e.message} Your booking code is ${booking.code}.`,
          close: 'Back to the resort',
        });
      }
      $('close').hidden = false;
    },
  }).open();
}

const letRoomGo = () =>
  busy($('close'), async () => {
    const { booking } = held;
    let now;
    try {
      now = (await api('/bookings/release', { code: booking.code, orderId: booking.orderId })).booking;
    } catch (e) {
      /* the hold ends by itself anyway */
    }
    if (now?.status === 'confirmed') return showDone(now); // the payment had already arrived
    hold(null);
    sheet.close();
    refresh().catch(() => {});
  });

// Closed the popup without paying? Keep a way back while the room is held.
const remindHeld = () =>
  offerResume(
    `Your ${held.booking.roomName} is held until ${time(held.booking.holdUntil)}.`,
    () =>
      stillHeld().then(
        (yes) => yes && showHeld(),
        (e) => showHeld(e.message),
      ),
    true,
  );
$('sheet-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (b)
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = 'Copied';
    } catch (err) {
      getSelection().selectAllChildren(b.parentElement);
    }
});
sheet.addEventListener('close', () => {
  if (held && !paying) remindHeld();
});

/* ---------- 3. My stays ---------- */

const account = $('account');
let found = []; // stays on show
let signingUp = false;

const field = (id, label, type, complete, more = '') =>
  `<label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${complete}" required ${more}>`;
const stateText = (b) =>
  ({
    held: 'Waiting for payment',
    confirmed: b.payment === 'paid' ? 'Booked and paid (test)' : 'Booked, pay at the resort',
    cancelled:
      {
        refunded: 'Cancelled, money sent back',
        'refund-due': 'Cancelled, refund on its way',
        refunding: 'Cancelled, refund on its way',
      }[b.payment] || 'Cancelled',
    expired: b.payment === 'refunded' ? 'Not booked, money sent back' : 'Not booked, payment not finished',
  })[b.status] || 'Being checked';

const stayHtml = (b) => `
  <li><h3>${b.roomName}</h3><p class="state ${b.status}">${stateText(b)}</p>
    <dl>${rows([['Code', b.code], ['Dates', `${day(fromKey(b.stay.in))} to ${day(fromKey(b.stay.out))}`], ['Total', rupees(b.price.total)], ...(b.status === 'confirmed' ? [['Free cancellation', cancelBy(b.stay.in)]] : [])])}</dl>
    ${b.canCancel ? `<p class="acts"><button class="link" type="button" data-cancel="${b.code}">Cancel this stay</button></p>` : ''}</li>`;

function drawAccount() {
  $('account-title').textContent = me ? `Hello, ${me.name}` : 'My stays';
  const stays = found.length ? `<ul class="stays">${found.map(stayHtml).join('')}</ul>` : '';
  $('account-body').innerHTML = me
    ? `
    ${stays || '<p class="empty">You have no stays yet. Book a room while you are logged in and it shows here.</p>'}
    <div class="pop-foot">${me.admin ? '<a class="btn ghost" href="admin.html">Open the admin page</a>' : ''}<button class="plain" type="button" data-act="logout">Log out</button></div>`
    : `
    <div class="account-forms">
      <form id="login"><h3>${signingUp ? 'Create an account' : 'Log in'}</h3>
        ${signingUp ? field('a-name', 'Name', 'text', 'name', 'maxlength="80"') : ''}
        ${field('a-email', 'Email', 'email', 'email')}
        ${field('a-password', signingUp ? 'Password, 8 or more characters' : 'Password', 'password', signingUp ? 'new-password' : 'current-password', signingUp ? 'minlength="8" maxlength="72"' : '')}
        <button class="btn" type="submit">${signingUp ? 'Create account' : 'Log in'}</button>
        <button class="plain" type="button" data-act="swap">${signingUp ? 'I have an account' : 'Create an account'}</button></form>
      <form id="find"><h3>Find a booking</h3>
        ${field('f-code', 'Booking code', 'text', 'off', 'maxlength="12" placeholder="CE7K2P9MQ"')}
        ${field('f-email', 'Email you booked with', 'email', 'email')}
        <button class="btn ghost" type="submit">Find it</button></form>
    </div>${stays}`;
}

async function openAccount() {
  $('account-error').textContent = '';
  let problem = '';
  found = me
    ? (
        await api('/my/bookings').catch((e) => {
          problem = e.message;
          if (e.status === 401) me = null;
          return { bookings: [] };
        })
      ).bookings
    : [];
  signingUp = false;
  drawAccount();
  if (problem) {
    $('account-error').textContent = problem;
    $('account-body').querySelector('.empty')?.remove();
  }
  account.showModal();
  $('account-title').focus();
}

// Runs a request from this popup and shows any problem at the bottom.
async function tryIn(button, work) {
  $('account-error').textContent = '';
  try {
    await busy(button, work);
  } catch (e) {
    $('account-error').textContent = e.message;
  }
}

account.addEventListener('submit', (e) => {
  e.preventDefault();
  tryIn(e.submitter, async () => {
    if (e.target.id === 'find') {
      const { booking } = await api('/bookings/find', { code: $('f-code').value, email: $('f-email').value });
      found = [Object.assign(booking, { email: $('f-email').value })];
    } else {
      const send = { email: $('a-email').value, password: $('a-password').value };
      me = (await api(signingUp ? '/auth/signup' : '/auth/login', signingUp ? { ...send, name: $('a-name').value } : send)).user;
      found = (await api('/my/bookings')).bookings;
      refresh().catch(() => {});
    }
    drawAccount();
    $('account-title').focus();
  });
});
account.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.act === 'swap') {
    signingUp = !signingUp;
    drawAccount();
    $('login').querySelector('input').focus();
  }
  if (b.dataset.act === 'logout')
    tryIn(b, async () => {
      await api('/auth/logout', {});
      me = null;
      found = [];
      $('g-name').value = $('g-email').value = $('g-phone').value = '';
      drawAccount();
      $('account-title').focus();
    });
  // Cancelling asks once more, in the same place, before anything happens.
  if (b.dataset.cancel) {
    b.parentElement.innerHTML = `<button class="btn small" type="button" data-sure="${b.dataset.cancel}">Yes, cancel it</button><button class="plain" type="button" data-act="keep">Keep it</button>`;
    account.querySelector('[data-sure]').focus();
  }
  if (b.dataset.act === 'keep') {
    drawAccount();
    $('account-title').focus();
  }
  if (b.dataset.sure)
    tryIn(b, async () => {
      const i = found.findIndex((x) => x.code === b.dataset.sure);
      found[i] = { ...found[i], ...(await api('/bookings/cancel', { code: b.dataset.sure, email: found[i].email })).booking };
      drawAccount();
      $('account-title').focus();
      refresh().catch(() => {});
    });
});

/* ---------- 4. Start ---------- */

if (LIVE) {
  root.classList.add('live');
  $('open-account').addEventListener('click', openAccount);
  let waiting = ''; // the message shown while the server wakes up
  const wake = () =>
    refresh()
      .then(() => {
        if (waiting && $('form-error').textContent === waiting) $('form-error').textContent = '';
      })
      .catch((e) => {
        $('form-error').textContent = waiting = e.message;
        if (e.status >= 502) setTimeout(wake, 4000); // asks again by itself until the rooms load
      });
  wake();
  addEventListener('pageshow', (e) => {
    if (e.persisted) refresh().catch(() => {});
  }); // back button
  if (held && new Date(held.booking.holdUntil) > new Date()) remindHeld();
  else hold(null);
}
