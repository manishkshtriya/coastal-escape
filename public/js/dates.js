/* Dates and guests: the calendar and the guest box.
   "stay" is the one place that holds the search. Everything else reads it. */

const { toKey, fromKey, addDays, nightsBetween, today } = Rules;
const day = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const dayMonth = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const weekday = (d) => d.toLocaleDateString('en-GB', { weekday: 'short' });
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const box = (name) => {
  try {
    return window[name];
  } catch (e) {
    return null;
  }
}; // some browsers block saving
const save = (place, key, value) => {
  try {
    place.setItem(key, JSON.stringify(value));
  } catch (e) {}
};
const load = (place, key) => {
  try {
    return JSON.parse(place.getItem(key));
  } catch (e) {
    return null;
  }
};

/* Start on a Friday at least a week away, for two nights, or carry on with the last search. */
const now = fromKey(today());
const friday = addDays(now, 7 + ((5 - now.getDay() + 7) % 7));
const stay = { in: toKey(friday), out: toKey(addDays(friday, 2)), adults: 2, kids: 0, rooms: 1 };
const last = load(box('sessionStorage'), 'ce-search');
if (last && last.in >= today()) Object.assign(stay, last);

const nights = () => nightsBetween(stay.in, stay.out);
const guests = () => stay.adults + stay.kids;
const when = () => `${day(fromKey(stay.in))} to ${day(fromKey(stay.out))}`;
const whoText = () => plural(stay.adults, 'adult', 'adults') + (stay.kids ? ', ' + plural(stay.kids, 'child', 'children') : '');

// Every change to the search goes through here. booking.js listens for "stay".
function setStay(change) {
  Object.assign(stay, change);
  save(box('sessionStorage'), 'ce-search', stay);
  document.dispatchEvent(new Event('stay'));
}

/* Real bookings per room and night. Empty in the demo. live.js fills it when the server is running. */
let booked = {};
const bookedOn = (room) => (key) => booked[room.id]?.[key] || 0;
const isBusy = (key) => ROOMS.reduce((n, room) => n + Rules.freeOn(room, key, bookedOn(room)(key)), 0) <= 8;

/* ---------- Calendar ---------- */

const cal = $('calendar');
let month; // first day of the first month on show
let draft = {}; // dates being picked, before "Use these dates"
let picking = 'in';

const monthHtml = (first) => {
  const y = first.getFullYear(),
    m = first.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const cells = Array.from({ length: days }, (_, i) => {
    const d = new Date(y, m, i + 1),
      key = toKey(d);
    const quiet = key < today() || nightsBetween(today(), key) > RULES.maxAhead;
    return `<button type="button" data-day="${key}" tabindex="-1" ${quiet ? 'disabled' : ''} class="${!quiet && isBusy(key) ? 'busy' : ''}">${i + 1}</button>`;
  });
  return `<div class="month"><h3>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3>
    <div class="week" aria-hidden="true">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="days" style="--first:${first.getDay() + 1}">${cells.join('')}</div></div>`;
};

function drawMonths(focusKey) {
  $('months').innerHTML = monthHtml(month) + monthHtml(new Date(month.getFullYear(), month.getMonth() + 1, 1));
  $('cal-prev').disabled = toKey(month) <= today();
  $('cal-next').disabled = nightsBetween(today(), toKey(month)) > 420; // about 14 months ahead
  paintDays();
  const target = focusKey && $('months').querySelector(`[data-day="${focusKey}"]`);
  if (target) {
    rove(target);
    target.focus();
  } else rove($('months').querySelector('[data-day].from') || $('months').querySelector('[data-day]:not([disabled])'));
}
// Only one day can be reached with Tab. The arrow keys move between days.
function rove(button) {
  $('months')
    .querySelectorAll('[tabindex="0"]')
    .forEach((b) => {
      b.tabIndex = -1;
    });
  if (button) button.tabIndex = 0;
}

function paintDays(hover) {
  const end = draft.out || (picking === 'out' && hover > draft.in ? hover : '');
  $('months')
    .querySelectorAll('[data-day]')
    .forEach((b) => {
      const key = b.dataset.day,
        from = key === draft.in,
        to = key === draft.out;
      b.classList.toggle('from', from);
      b.classList.toggle('to', key === end && end !== draft.in);
      b.classList.toggle('between', key > draft.in && key < end);
      b.setAttribute('aria-pressed', String(from || to));
      b.setAttribute(
        'aria-label',
        fromKey(key)
          .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          .replace(',', '') + (from ? ', check-in' : to ? ', check-out' : ''),
      );
    });
  $('cal-help').textContent = draft.out
    ? `${day(fromKey(draft.in))} to ${day(fromKey(draft.out))}, ${plural(nightsBetween(draft.in, draft.out), 'night', 'nights')}`
    : `Check-in ${day(fromKey(draft.in))}. Now choose check-out.`;
}

function pickDay(key) {
  if (picking === 'in' || key <= draft.in) {
    draft = { in: key };
    picking = 'out';
  } else if (nightsBetween(draft.in, key) > RULES.maxNights) {
    $('cal-help').textContent = `The longest stay is ${RULES.maxNights} nights. Choose an earlier check-out.`;
    return;
  } else {
    draft.out = key;
    picking = 'in';
  }
  paintDays();
}

function openCalendar(which) {
  draft = { in: stay.in, out: stay.out };
  picking = which;
  const first = fromKey(stay[which]);
  month = new Date(first.getFullYear(), first.getMonth(), 1);
  $('months').className = 'months';
  drawMonths();
  $('cal-title').textContent = which === 'in' ? 'Choose your dates' : 'Choose your check-out date';
  if (which === 'out') {
    draft.out = '';
    paintDays();
  }
  cal.showModal();
  $('cal-title').focus();
}

const moveMonth = (n, focusKey) => {
  $('months').className = 'months ' + (n > 0 ? 'next' : 'prev');
  month = new Date(month.getFullYear(), month.getMonth() + n, 1);
  drawMonths(focusKey);
};
$('cal-prev').addEventListener('click', () => moveMonth(-1));
$('cal-next').addEventListener('click', () => moveMonth(1));
$('months').addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]');
  if (b) {
    rove(b);
    pickDay(b.dataset.day);
  }
});
$('months').addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-day]');
  if (b && picking === 'out' && !b.disabled) paintDays(b.dataset.day);
});
$('months').addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  const b = e.target.closest('[data-day]');
  if (!step || !b) return;
  e.preventDefault();
  const key = toKey(addDays(fromKey(b.dataset.day), step));
  if (key < today() || nightsBetween(today(), key) > RULES.maxAhead) return;
  const next = $('months').querySelector(`[data-day="${key}"]`);
  if (next?.offsetWidth) {
    rove(next);
    next.focus();
    if (picking === 'out') paintDays(key);
  } else moveMonth(step < 0 ? -1 : 1, key);
});
$('cal-done').addEventListener('click', () => {
  // No new check-out picked: keep the old one, or use one night if check-in moved.
  const out = draft.out || (draft.in === stay.in ? stay.out : toKey(addDays(fromKey(draft.in), 1)));
  setStay({ in: draft.in, out });
  cal.close();
});

/* ---------- Guests and rooms ---------- */

const STEPS = [
  { key: 'adults', name: 'Adults', note: '13 and older', min: 1, max: 12 },
  { key: 'kids', name: 'Children', note: '0 to 12', min: 0, max: 8 },
  { key: 'rooms', name: 'Rooms', note: `Up to ${RULES.maxRooms}`, min: 1, max: RULES.maxRooms },
];
$('steppers').innerHTML = STEPS.map(
  (s) => `
  <div class="step"><p id="step-${s.key}"><b>${s.name}</b> <span>${s.note}</span></p>
    <button type="button" data-step="${s.key}" data-by="-1" aria-label="Fewer ${s.name.toLowerCase()}">−</button>
    <output id="out-${s.key}" aria-live="polite"></output>
    <button type="button" data-step="${s.key}" data-by="1" aria-label="More ${s.name.toLowerCase()}">+</button></div>`,
).join('');

function paintSteps() {
  STEPS.forEach((s) => {
    setText($('out-' + s.key), stay[s.key]);
    const [less, more] = $('steppers').querySelectorAll(`[data-step=${s.key}]`);
    less.disabled = stay[s.key] <= s.min;
    more.disabled = stay[s.key] >= s.max;
  });
}
$('steppers').addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b) return;
  setStay({ [b.dataset.step]: stay[b.dataset.step] + Number(b.dataset.by) });
  paintSteps();
  $('guests-note').textContent = stay.rooms > stay.adults ? 'Each room needs at least one adult.' : '';
});

/* Any button with data-pick opens the right box */
document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-pick]')?.dataset.pick;
  if (pick === 'guests') {
    paintSteps();
    $('guests-note').textContent = '';
    $('guests').showModal();
    $('guests-title').focus();
  } else if (pick) openCalendar(pick);
});
