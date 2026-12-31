/* Checks everything a browser sends before the server uses it. */
const { RULES, EXTRAS } = require('../public/js/resort.js');
const Rules = require('../public/js/rules.js');
const bad = (message) => Object.assign(new Error(message), { status: 400 });

const text = (v, max) =>
  (typeof v === 'object' ? '' : String(v ?? ''))
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);
function email(v) {
  const e = text(v, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw bad('Enter a valid email address.');
  return e;
}
// Indian mobile numbers become +91XXXXXXXXXX. Other countries need their + code.
function phone(v) {
  const p = text(v, 24).replace(/[\s()-]/g, '');
  if (/^(\+?91|0)?[6-9]\d{9}$/.test(p)) return '+91' + p.slice(-10);
  if (/^\+\d{8,15}$/.test(p) && !p.startsWith('+91')) return p;
  throw bad('Enter a 10-digit mobile number, or start with + and the country code.');
}
function whole(v, min, max, name) {
  if (!Number.isInteger(v) || v < min || v > max) throw bad(`Check the number of ${name}.`);
  return v;
}
function date(v) {
  const key = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Rules.toKey(Rules.fromKey(key)) !== key) throw bad('Choose your dates again.');
  return key;
}
function stay(v) {
  v ??= {};
  const s = {
    in: date(v.in),
    out: date(v.out),
    adults: whole(v.adults, 1, 12, 'adults'),
    kids: whole(v.kids, 0, 8, 'children'),
    rooms: whole(v.rooms, 1, RULES.maxRooms, 'rooms'),
  };
  const nights = Rules.nightsBetween(s.in, s.out);
  if (s.in < Rules.today()) throw bad('Check-in is in the past. Choose new dates.');
  if (nights < 1 || nights > RULES.maxNights) throw bad(`Stays can be 1 to ${RULES.maxNights} nights.`);
  if (Rules.nightsBetween(Rules.today(), s.in) > RULES.maxAhead) throw bad('Choose a date in the next 16 months.');
  return s;
}
const extras = (v) => (Array.isArray(v) ? EXTRAS.map((x) => x.id).filter((id) => v.includes(id)) : []);
const code = (v) => text(v, 12).toUpperCase();

module.exports = { text, email, phone, stay, extras, code };
