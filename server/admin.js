/* The resort team's side of the API. app.js lets only admins reach these. */
const { Router } = require('express');
const { trusted, Booking, RoomSetting } = require('./models');
const { problem, liveRooms, cancelBooking, refund, expireOld, publicBooking } = require('./bookings');
const clean = require('./clean');
const Rules = require('../public/js/rules.js');

function createAdmin({ payments }) {
  const router = Router();
  const full = (b) => ({ ...publicBooking(b), created: b.createdAt });
  const find = async (code) => {
    const booking = await Booking.findOne({ code: clean.code(code) });
    if (!booking) throw problem(404, 'Booking not found.');
    return booking;
  };

  router.get('/overview', async (req, res) => {
    await expireOld(payments);
    const today = Rules.today();
    const upcoming = await Booking.find({ status: 'confirmed', out: trusted({ $gt: today }) }).lean();
    const sum = (list) => list.reduce((n, b) => n + b.price.total, 0);
    res.json({
      rooms: await liveRooms(),
      numbers: {
        upcoming: upcoming.length,
        arriving: upcoming.filter((b) => b.in === today).length,
        paid: sum(upcoming.filter((b) => b.payment.status === 'paid')),
        toCollect: sum(upcoming.filter((b) => b.pay === 'resort')),
        refundsDue: await Booking.countDocuments({ 'payment.status': 'refund-due' }),
      },
    });
  });
  router.get('/bookings', async (req, res) => {
    const status = ['held', 'confirmed', 'cancelled', 'expired', 'late'].find((s) => s === req.query.status);
    const list = await Booking.find(status ? { status } : {})
      .sort('-createdAt')
      .limit(200)
      .lean();
    res.json({ bookings: list.map(full) });
  });
  router.post('/bookings/:code/cancel', async (req, res) =>
    res.json({ booking: full(await cancelBooking(await find(req.params.code), payments, { byResort: true })) }),
  );
  // Only for refunds that failed the first time.
  router.post('/bookings/:code/refund', async (req, res) => {
    const booking = await find(req.params.code);
    if (booking.payment.status !== 'refund-due') throw problem(409, 'There is no refund to retry.');
    res.json({ booking: full(await refund(booking, payments)) });
  });

  router.patch('/rooms/:id', async (req, res) => {
    if (!(await liveRooms()).some((r) => r.id === req.params.id)) throw problem(404, 'Room not found.');
    const { price, count, closed } = req.body;
    if (!Number.isInteger(price) || price < 500 || price > 500000) throw problem(400, 'Enter a price from ₹500 to ₹5,00,000.');
    if (!Number.isInteger(count) || count < 0 || count > 200) throw problem(400, 'Enter how many rooms, from 0 to 200.');
    await RoomSetting.updateOne({ _id: req.params.id }, { $set: { price, count, closed: closed === true } }, { upsert: true });
    res.json({ rooms: await liveRooms() });
  });
  return router;
}
module.exports = { createAdmin };
