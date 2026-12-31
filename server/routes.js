/* The guest side of the API: rooms, bookings and payments */
const express = require('express');
const { trusted, Night, Booking, WebhookEvent } = require('./models');
const {
  problem,
  liveRooms,
  createBooking,
  confirmPaid,
  endHold,
  expireOld,
  cancelBooking,
  publicBooking,
} = require('./bookings');
const clean = require('./clean');
const Rules = require('../public/js/rules.js');

function createRoutes({ payments, auth, limit }) {
  const api = express.Router();

  // Everything the page needs when it opens: prices, real bookings per night, and who is logged in.
  api.get('/resort', async (req, res) => {
    await expireOld(payments);
    const booked = {};
    for (const n of await Night.find({ date: trusted({ $gte: Rules.today() }), booked: trusted({ $gt: 0 }) }).lean())
      (booked[n.room] ||= {})[n.date] = n.booked;
    const rooms = (await liveRooms()).map(({ id, price, count, closed }) => ({ id, price, count, closed }));
    res.json({ rooms, booked, payments: payments.ready, user: auth.publicUser(req.user) });
  });

  api.post('/bookings', limit, async (req, res) => {
    const b = req.body;
    const guest = { name: clean.text(b.guest?.name, 80), email: clean.email(b.guest?.email), phone: clean.phone(b.guest?.phone) };
    if (!guest.name) throw problem(400, 'Enter your name.');
    const booking = await createBooking(
      {
        stay: clean.stay(b.stay),
        roomId: String(b.room || ''),
        extras: clean.extras(b.extras),
        guest,
        pay: b.pay === 'now' ? 'now' : 'resort',
        user: req.user,
        seen: b.total,
      },
      payments,
    );
    res.status(201).json({
      booking: publicBooking(booking),
      checkout:
        booking.status === 'held'
          ? { key: payments.keyId, order_id: booking.payment.orderId, amount: booking.price.total * 100, currency: 'INR' }
          : null,
    });
  });

  // The guest closed the payment window and does not want the room.
  api.post('/bookings/release', limit, async (req, res) => {
    const booking = await Booking.findOne({ code: clean.code(req.body.code), 'payment.orderId': String(req.body.orderId || '') });
    if (!booking) throw problem(404, 'Booking not found.');
    res.json({ booking: publicBooking(await endHold(booking, payments)) });
  });

  api.get('/my/bookings', auth.mustLogIn, async (req, res) => {
    const mine = await Booking.find({ user: req.user._id, status: trusted({ $in: ['held', 'confirmed', 'cancelled'] }) })
      .sort('-createdAt')
      .limit(50)
      .lean();
    res.json({ bookings: mine.map(publicBooking) });
  });

  // Guests without an account use their code and the email they booked with.
  const byCodeAndEmail = async (body) => {
    const booking = await Booking.findOne({ code: clean.code(body.code), 'guest.email': clean.email(body.email) });
    if (!booking) throw problem(404, 'No booking matches that code and email.');
    return booking;
  };
  api.post('/bookings/find', limit, async (req, res) => res.json({ booking: publicBooking(await byCodeAndEmail(req.body)) }));
  api.post('/bookings/cancel', limit, async (req, res) => {
    const own = req.user && (await Booking.findOne({ code: clean.code(req.body.code), user: req.user._id }));
    res.json({ booking: publicBooking(await cancelBooking(own || (await byCodeAndEmail(req.body)), payments)) });
  });

  // The browser tells us the payment is done. We check the signature, then ask Razorpay ourselves.
  api.post('/payments/verify', async (req, res) => {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
    const booking = await Booking.findOne({ 'payment.orderId': String(orderId || 'none') });
    if (!payments.ready || !booking || !payments.signatureOk(booking.payment.orderId, String(paymentId), signature))
      throw problem(400, 'We could not verify this payment.');
    res.json({ booking: publicBooking(await confirmPaid(booking, String(paymentId), payments)) });
  });

  return api;
}

/* Razorpay calls this by itself, even if the guest closed the page after paying.
   It needs the body exactly as it was sent, so it is set up before the JSON reader. */
function createWebhook({ payments }) {
  return [
    express.raw({ type: 'application/json', limit: '200kb' }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || !payments.webhookOk(req.body, req.get('x-razorpay-signature') || ''))
        return res.status(400).json({ error: 'Bad signature' });
      const id = req.get('x-razorpay-event-id'),
        event = JSON.parse(req.body);
      if (id && (await WebhookEvent.exists({ _id: id }))) return res.json({ ok: true });
      const payment = event.payload?.payment?.entity;
      if (['payment.captured', 'payment.authorized', 'order.paid'].includes(event.event) && payment?.order_id) {
        const booking = await Booking.findOne({ 'payment.orderId': String(payment.order_id) });
        if (booking) await confirmPaid(booking, String(payment.id), payments);
      }
      if (id) await WebhookEvent.updateOne({ _id: id }, {}, { upsert: true });
      res.json({ ok: true });
    },
  ];
}
module.exports = { createRoutes, createWebhook };
