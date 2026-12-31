/* The booking rules. The browser and the server both use this one file.
   The browser uses it to show answers quickly. The server uses it again before it takes a booking,
   because anything in a browser can be changed by the person using it. */

const Rules = (({ RULES, EXTRAS }) => {
  /* ---------- Dates. A date is always text like 2027-01-08 ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const nightsBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);
  const nightsOf = (stay) =>
    Array.from({ length: nightsBetween(stay.in, stay.out) }, (_, i) => toKey(addDays(fromKey(stay.in), i)));
  // Today at the resort, wherever the guest or the server is.
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  /* ---------- Free rooms ---------- */
  // From 20 December to 3 January two more of every room are taken (sample).
  const isPeak = (key) => {
    const md = key.slice(5);
    return md >= '12-20' || md <= '01-03';
  };
  // Rooms left on one night. "booked" is the number of real bookings the server knows about.
  function freeOn(room, key, booked = 0) {
    const weekend = [5, 6].includes(fromKey(key).getDay()) ? room.weekend : 0;
    return Math.max(0, room.count - room.taken - weekend - (isPeak(key) ? 2 : 0) - booked);
  }

  /* Can this group book this room?
     Step 1: do the guests fit?  Step 2: is the room free on every night?
     bookedOn(key) gives the real bookings for a night. */
  function check(room, stay, bookedOn = () => 0) {
    const guests = stay.adults + stay.kids,
      need = Math.ceil(guests / room.sleeps);
    if (room.closed) return { ok: false, code: 'closed' };
    if (stay.rooms > stay.adults) return { ok: false, code: 'adults' };
    if (stay.rooms < need) return { ok: false, code: 'size', need, guests };
    let left = Infinity;
    for (const key of nightsOf(stay)) {
      const free = freeOn(room, key, bookedOn(key));
      if (free < stay.rooms) return { ok: false, code: 'full', night: key, left: free };
      left = Math.min(left, free);
    }
    return { ok: true, left };
  }

  /* ---------- Money. Whole rupees ---------- */
  const runs = (extra, inKey) => !extra.months || extra.months.includes(Number(inKey.slice(5, 7)));
  function price(room, stay, extraIds = []) {
    const nights = nightsBetween(stay.in, stay.out);
    const full = room.price * nights * stay.rooms;
    const off = nights >= RULES.offer.nights ? Math.round((full * RULES.offer.percent) / 100) : 0;
    const times = { trip: 1, person: stay.adults + stay.kids };
    const extras = EXTRAS.filter((x) => extraIds.includes(x.id) && runs(x, stay.in)).map((x) => ({
      id: x.id,
      name: x.name,
      cost: x.price * times[x.per],
    }));
    const stayTotal = full - off;
    return { nights, full, off, extras, stayTotal, total: stayTotal + extras.reduce((n, x) => n + x.cost, 0) };
  }

  /* ---------- Cancelling ---------- */
  // Check-in time at the resort, minus the notice hours.
  const cancelDeadline = (inKey) => new Date(new Date(`${inKey}T${pad(RULES.checkIn)}:00:00+05:30`) - RULES.cancelHours * 36e5);
  const canCancel = (inKey, now = new Date()) => now < cancelDeadline(inKey);

  return { toKey, fromKey, addDays, nightsBetween, nightsOf, today, freeOn, check, runs, price, cancelDeadline, canCancel };
})(typeof module === 'object' ? require('./resort.js') : { RULES, EXTRAS });

if (typeof module === 'object') module.exports = Rules;
