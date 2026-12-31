/* Booking: 1 the rules in words, 2 room cards, 3 search, 4 room page, 5 summary, 6 places, 7 start */

const rupees = (n) => '₹' + n.toLocaleString('en-IN');
const clock = (h) => (h === 12 ? '12 noon' : (h > 12 ? h - 12 : h) + (h > 12 ? ' pm' : ' am')).replace(' ', '\u00a0');
const list = (items) => items.map((x) => `<li>${x}</li>`).join('');
const rows = (pairs) => pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

/* ---------- 1. The rules, in words ---------- */

// The next start date when this room is free for the same number of nights.
function nextFree(room) {
  for (let i = 1; i <= 60; i++) {
    const from = addDays(fromKey(stay.in), i),
      change = { in: toKey(from), out: toKey(addDays(from, nights())) };
    if (Rules.check(room, { ...stay, ...change }, bookedOn(room)).ok) return change;
  }
  return null;
}

// rules.js gives the answer. This turns it into a sentence, and a button that fixes the problem.
function check(room) {
  const a = Rules.check(room, stay, bookedOn(room));
  if (a.ok) return { ok: true, why: a.left <= 2 ? `${a.left} left for your dates` : 'Free for your dates' };
  if (a.code === 'closed') return { ok: false, why: 'Not taking bookings right now' };
  if (a.code === 'adults') return { ok: false, why: 'Each room needs at least one adult' };
  if (a.code === 'size') {
    const can = a.need <= RULES.maxRooms && a.need <= stay.adults && a.need <= room.count;
    return {
      ok: false,
      why: `Sleeps ${room.sleeps}, so ${a.guests} guests need ${a.need} rooms`,
      fix: can && { text: `Use ${a.need} rooms`, change: { rooms: a.need } },
    };
  }
  const next = nextFree(room),
    night = day(fromKey(a.night));
  return {
    ok: false,
    why: a.left ? `Only ${a.left} left on ${night}` : `Full on ${night}`,
    fix: next && { text: `Move to ${day(fromKey(next.in))}`, change: next },
  };
}

const cost = (room, extras = []) => Rules.price(room, stay, extras);
function costText(room) {
  const c = cost(room);
  return `${rupees(c.stayTotal)} for ${plural(c.nights, 'night', 'nights')}${stay.rooms > 1 ? `, ${stay.rooms} rooms` : ''}${c.off ? `, ${RULES.offer.percent}% off included` : ''}`;
}

// "48 hours before" becomes a real day and time at the resort, so the guest has nothing to work out.
function cancelBy(inKey = stay.in) {
  if (!Rules.canCancel(inKey)) return `Not for these dates: check-in is less than ${RULES.cancelHours} hours away`;
  const t = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(Rules.cancelDeadline(inKey))
      .map((p) => [p.type, p.value]),
  );
  return `Until ${t.weekday} ${t.day} ${t.month}, ${clock(Number(t.hour))}`;
}

/* ---------- 2. Room cards ---------- */

const sleeps = (room) => `Up to ${room.sleeps} guests`;
const cards = ROOMS.map((room) => {
  const el = document.createElement('article');
  el.className = 'room';
  el.innerHTML = `
    ${slides(room.photos, room.name, '(max-width: 900px) 100vw, 60vw')}
    <div class="room-text">
      <h3>${room.name}</h3>
      <p class="about-room">${room.about}</p>
      <dl class="facts">${rows([
        ['Bed', room.bed],
        ['Guests', sleeps(room)],
        ['View', room.view],
        ['Size', room.size],
        ['Beach', room.beach],
        ['Access', room.access],
      ])}</dl>
      <ul class="amen">${list(room.amenities)}</ul>
      <div class="room-foot">
        <p class="price"><strong>${rupees(room.price)}</strong> <span>a night, sample price</span></p>
        <p class="fit"></p>
        <p class="total"></p>
        <div class="btns"><button class="btn book-now" type="button" aria-label="Book now, ${room.name}">Book now</button><button class="btn fix" type="button"></button><button class="btn ghost view" type="button" aria-label="View room details, ${room.name}">View room details</button></div>
      </div>
    </div>`;
  startSlides(el, room.photos, room.name);
  el.querySelector('.view').addEventListener('click', () => openRoom(room, el.querySelector('.slides')));
  el.querySelector('.book-now').addEventListener('click', () => openSheet(room));
  el.querySelector('.fix').addEventListener('click', () => {
    setStay(check(room).fix.change);
    el.querySelector('.book-now').focus();
  });
  return { room, el };
});

const SORTS = {
  pick: () => 0,
  low: (a, b) => a.room.price - b.room.price,
  high: (a, b) => b.room.price - a.room.price,
  size: (a, b) => b.room.sleeps - a.room.sleeps,
};

/* ---------- 3. Search ---------- */

// Runs after every change to the dates, guests, sort order or filter.
function update() {
  for (const side of ['in', 'out']) {
    setText($('show-' + side), dayMonth(fromKey(stay[side])));
    setText($(`show-${side}-day`), weekday(fromKey(stay[side])));
  }
  const saves = nights() >= RULES.offer.nights; // long enough for the offer: the badge changes colour and the line below says so
  setText($('show-nights'), plural(nights(), 'night', 'nights'));
  $('search').classList.toggle('saves', saves);
  if (saves) $('given').textContent = `${plural(nights(), 'night', 'nights')}, so ${RULES.offer.percent}% is already taken off.`;
  setText($('show-guests'), `${whoText()}, ${plural(stay.rooms, 'room', 'rooms')}`);
  $('form-error').textContent =
    stay.rooms > stay.adults ? 'Each room needs at least one adult. Add an adult or choose fewer rooms.' : '';
  let free = 0;
  [...cards].sort(SORTS[$('sort').value]).forEach(({ room, el }, i) => {
    const answer = check(room),
      fix = el.querySelector('.fix');
    free += answer.ok;
    el.hidden = $('only').checked && !answer.ok;
    el.classList.toggle('no-fit', !answer.ok);
    el.querySelector('.price strong').textContent = rupees(room.price);
    setText(el.querySelector('.fit'), answer.why);
    setText(el.querySelector('.total'), answer.ok ? costText(room) : '');
    el.querySelector('.book-now').hidden = !answer.ok;
    fix.hidden = !answer.fix;
    fix.textContent = answer.fix ? answer.fix.text : '';
    if ($('room-list').children[i] !== el) $('room-list').insertBefore(el, $('room-list').children[i] || null); // moving a card resets its photos, so only when needed
  });
  $('none').hidden = !$('only').checked || free > 0;
  $('result').textContent =
    `${free} of ${ROOMS.length} room types are free for ${plural(guests(), 'guest', 'guests')} in ${plural(stay.rooms, 'room', 'rooms')}, ${when()}.`;
}
document.addEventListener('stay', () => {
  update();
  paintPlaces();
});
$('sort').addEventListener('change', update);
$('only').addEventListener('change', update);
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  if (stay.rooms > stay.adults) return $('search').querySelector('[data-pick=guests]').focus();
  $('rooms').scrollIntoView({ behavior: calm() ? 'instant' : 'smooth' });
  $('rooms').focus({ preventScroll: true });
});

/* ---------- 4. Room page ---------- */

const page = $('room-page');

// "from" is the photo on the room card. It grows into the photo at the top of this page.
function openRoom(room, from) {
  if (page.open) return fillRoom(room);
  morph(
    from,
    () => {
      fillRoom(room);
      page.showModal();
      page.scrollTop = 0;
      page.home = from;
      visit(room);
      $('page-title').focus({ preventScroll: true });
    },
    () => page.querySelector('.slides'),
  );
}

function fillRoom(room) {
  page.room = room;
  const answer = check(room);
  page.innerHTML = `
    <button class="x" type="button" data-close aria-label="Close room details"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    ${slides(room.photos, room.name, '(max-width: 1100px) 100vw, 1100px')}
    <div class="p-body">
      <div class="p-main">
        <h2 id="page-title" tabindex="-1">${room.name}</h2>
        <p class="lead">${room.about}</p>
        <dl class="facts">${rows([
          ['Bed', room.bed],
          ['Guests', sleeps(room)],
          ['View', room.view],
          ['Size', room.size],
          ['Beach', room.beach],
          ['Access', room.access],
        ])}</dl>
        <h3>In the room</h3>
        <ul class="amen">${list([...room.amenities, ...room.more])}</ul>
      </div>
      <div class="p-side">
        <p class="price"><strong>${rupees(room.price)}</strong> <span>a night, sample price</span></p>
        <dl>${rows([
          ['Dates', when()],
          ['Guests', `${whoText()}, ${plural(stay.rooms, 'room', 'rooms')}`],
          ['Check-in', 'From ' + clock(RULES.checkIn)],
          ['Check-out', 'By ' + clock(RULES.checkOut)],
          ['Included', 'Breakfast every morning'],
          ['Free cancellation', cancelBy()],
        ])}</dl>
        <p class="fit ${answer.ok ? '' : 'bad'}">${answer.why}</p>
        ${answer.ok ? `<p class="total">${costText(room)}</p><button class="btn" type="button" data-act="book">Book now</button>` : ''}
        ${answer.fix ? `<button class="btn" type="button" data-act="fix">${answer.fix.text}</button>` : ''}
        <button class="btn ghost" type="button" data-act="in">Change dates</button>
        <button class="btn ghost" type="button" data-act="guests">Change guests</button>
      </div>
    </div>`;
  startSlides(page, room.photos, room.name);
  page.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'fix') {
      setStay(answer.fix.change);
      openRoom(room);
      page.querySelector('[data-act]').focus();
    }
    if (act === 'book') {
      page.close();
      openSheet(room);
    }
    if (act === 'in' || act === 'guests') {
      page.close();
      $('search').querySelector(`[data-pick=${act}]`).click();
    }
  };
}

// A room gets its own step in the browser's history, so the Back button closes it instead of leaving the site.
function visit(room) {
  setHash(root.dataset.look);
  try {
    history.pushState({ room: room.id }, '', '#' + room.id);
  } catch (e) {}
}
page.addEventListener('close', () => {
  if (history.state?.room) history.back();
});
addEventListener('popstate', () => {
  if (page.open && !history.state?.room) page.close();
});

/* ---------- 5. Summary ----------
   In the demo it ends here. With the server running, live.js takes over at "confirm". */

const sheet = $('sheet');
const wanted = new Set(load(box('sessionStorage'), 'ce-extras') || []); // add-ons the guest has chosen
let current = null; // the room while the summary is open
let sheetStep = 'summary'; // summary, then held (waiting for payment), then done

// Boats and shows do not run all year, so an add-on can be off for these dates.
const chosen = () => EXTRAS.filter((x) => wanted.has(x.id) && Rules.runs(x, stay.in)).map((x) => x.id);

function drawExtras() {
  $('extras')
    .querySelectorAll('label')
    .forEach((l) => l.remove());
  $('extras').insertAdjacentHTML(
    'beforeend',
    EXTRAS.map((x) => {
      const on = Rules.runs(x, stay.in);
      return `<label><input type="checkbox" value="${x.id}" ${on ? '' : 'disabled'} ${wanted.has(x.id) && on ? 'checked' : ''}><span>${x.name}<small>${on ? `${rupees(x.price)} a ${x.per}` : x.off}</small></span></label>`;
    }).join(''),
  );
}

const stayRows = (name, s) =>
  rows([
    ['Room', name],
    ['Dates', `${day(fromKey(s.in))} to ${day(fromKey(s.out))}`],
    ['Guests', plural(s.adults, 'adult', 'adults') + (s.kids ? ', ' + plural(s.kids, 'child', 'children') : '')],
    ['Rooms', s.rooms],
    ['Included', 'Breakfast'],
    ['Free cancellation', cancelBy(s.in)],
  ]);
const priceRows = (c, s) =>
  rows([
    [`${plural(s.rooms, 'room', 'rooms')}, ${plural(c.nights, 'night', 'nights')}`, rupees(c.full)],
    ...(c.off ? [[RULES.offer.percent + '% off longer stays', '−' + rupees(c.off)]] : []),
    ...c.extras.map((x) => [x.name, rupees(x.cost)]),
    ['Total to pay (sample, no tax added)', rupees(c.total)],
  ]);

function drawSheet() {
  const c = cost(current, chosen());
  $('sheet-list').innerHTML = stayRows(current.name, stay);
  $('sheet-price').innerHTML = priceRows(c, stay);
  $('confirm').textContent = !LIVE
    ? 'Finish demo booking, ' + rupees(c.total)
    : $('pay-now').checked
      ? `Pay ${rupees(c.total)} (test)`
      : 'Book now, pay at the resort';
  $('share').href =
    'https://wa.me/?text=' +
    encodeURIComponent(
      [
        'Coastal Escape (demo), ' + current.name,
        when(),
        `${whoText()}, ${plural(stay.rooms, 'room', 'rooms')}`,
        'Sample total: ' + rupees(c.total),
        ...(window.top === window ? [location.origin + location.pathname + '#' + current.id] : []),
      ].join('\n'),
    );
  save(box('localStorage'), 'ce-unfinished', { room: current.id, stay });
}

// Changes the words and buttons of the summary for each step.
function setSheet(step, { title, note, confirm, close, error = '' }) {
  sheetStep = step;
  sheet.classList.toggle('done', step === 'done');
  sheet.classList.remove('wait');
  $('sheet-title').textContent = title;
  $('sheet-note').textContent = note;
  $('sheet-error').textContent = error;
  $('sheet-choices').hidden = step !== 'summary';
  $('share').hidden = step !== 'summary';
  $('confirm').hidden = step === 'done';
  if (confirm) $('confirm').textContent = confirm;
  $('close').textContent = close;
  sheet.scrollTop = 0;
}

function openSheet(room) {
  if (!check(room).ok) return openRoom(room);
  current = room;
  setSheet('summary', {
    title: 'Your stay',
    note: LIVE ? 'Test payments only. No real money is taken.' : 'Sample prices. Nothing will be booked or charged.',
    close: 'Go back',
  });
  drawExtras();
  drawSheet();
  if (!sheet.open) sheet.showModal();
  $('sheet-title').focus();
}

function keepExtra(id, on) {
  wanted[on ? 'add' : 'delete'](id);
  save(box('sessionStorage'), 'ce-extras', [...wanted]);
  paintPlaces();
}
$('extras').addEventListener('change', (e) => {
  keepExtra(e.target.value, e.target.checked);
  drawSheet();
});
document.querySelectorAll('[name=pay]').forEach((r) => r.addEventListener('change', drawSheet));

function finishDemo() {
  const pay = $('pay-now').checked ? 'You chose to pay now, but no payment was taken.' : 'You chose to pay at the resort.';
  setSheet('done', {
    title: 'Demo booking complete',
    note: `This is where a real resort would confirm your room. No room was reserved. ${pay}`,
    close: 'Back to the resort',
  });
  $('sheet-title').focus();
  forget();
}
$('confirm').addEventListener('click', () => (LIVE ? confirmLive() : finishDemo()));
$('close').addEventListener('click', () => (sheetStep === 'held' ? letRoomGo() : sheet.close()));

// Someone who left halfway sees where they stopped when they come back.
function forget() {
  try {
    localStorage.removeItem('ce-unfinished');
  } catch (e) {}
  $('resume').hidden = true;
}
// "now" is for a room waiting for payment. That one stays at the bottom of the window, because time is running.
function offerResume(text, go, now = false) {
  $('resume-text').textContent = text;
  $('resume').classList.toggle('now', now);
  $('resume').hidden = false;
  $('resume-go').onclick = () => {
    $('resume').hidden = true;
    go();
  };
}
$('resume-no').addEventListener('click', forget);

/* ---------- 6. Places ---------- */

const mapLink = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
$('place-list').innerHTML = PLACES.map(
  (p) => `
  <li id="place-${p.id}"><figure class="photo pan">${photo(p.photo, p.alt, '(max-width: 700px) 62vw, 50vw')}</figure>
    <div><h3>${p.name}</h3><p class="away">${p.away}</p><p>${p.text}</p><p class="acts">
      ${p.extra ? `<button class="link" type="button" data-extra="${p.extra}"></button>` : ''}
      ${p.map ? `<a class="link" href="${mapLink(p.map)}" target="_blank" rel="noopener" aria-label="See on the map, ${p.name}">See on the map</a>` : ''}
      ${p.link ? `<a class="link" href="${p.link[0]}">${p.link[1]}</a>` : ''}</p></div></li>`,
).join('');

function paintPlaces() {
  $('place-list')
    .querySelectorAll('[data-extra]')
    .forEach((b) => {
      const x = EXTRAS.find((e) => e.id === b.dataset.extra),
        open = Rules.runs(x, stay.in),
        on = open && wanted.has(x.id);
      b.disabled = !open; // boats and shows stop for part of the year
      b.setAttribute('aria-pressed', String(on));
      b.textContent = !open
        ? `${x.off}, so not on your dates`
        : on
          ? 'Added to your stay'
          : `Add to your stay, ${rupees(x.price)} a ${x.per}`;
      b.setAttribute('aria-label', `${b.textContent}, ${x.name}`);
    });
}
$('place-list').addEventListener('click', (e) => {
  const id = e.target.closest('[data-extra]')?.dataset.extra;
  if (id) keepExtra(id, !wanted.has(id));
});

/* ---------- 7. Start ---------- */

const RULE_TEXT = {
  percent: RULES.offer.percent,
  nights: RULES.offer.nights,
  cancel: RULES.cancelHours,
  checkIn: clock(RULES.checkIn),
  checkOut: clock(RULES.checkOut),
};
document.querySelectorAll('[data-rule]').forEach((el) => {
  el.textContent = RULE_TEXT[el.dataset.rule];
});
$('credit-list').innerHTML = CREDITS.map(
  ([what, who, url, licence]) =>
    `<li>${what}${who ? ': ' + who.replace('&', '&amp;') : ''}, <a href="${url}">${licence || 'Unsplash'}</a></li>`,
).join('');

paintPlaces();
update();
const left = load(box('localStorage'), 'ce-unfinished'),
  leftRoom = left && ROOMS.find((r) => r.id === left.room);
if (leftRoom && left.stay.in >= today()) {
  offerResume(`You were looking at the ${leftRoom.name} for ${day(fromKey(left.stay.in))}.`, () => {
    setStay(left.stay);
    openSheet(leftRoom);
  });
}

function followHash() {
  const name = location.hash.slice(1),
    room = ROOMS.find((r) => r.id === name);
  if (Object.hasOwn(ORDER, name)) changeLook(name);
  else if (room && !page.open) openRoom(room);
}
addEventListener('hashchange', followHash);
followHash();
