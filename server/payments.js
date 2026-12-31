/* Razorpay: make an order, check a signature, read a payment, give money back.
   Razorpay counts in paise, so every amount is rupees x 100. */
const crypto = require('crypto');

const sign = (text, secret) => crypto.createHmac('sha256', secret).update(text).digest('hex');
// Compares in a way that takes the same time for a right or wrong guess.
function same(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function createPayments({ client, keyId, keySecret, webhookSecret }) {
  const ready = Boolean(client && keyId && keySecret);
  return {
    ready,
    keyId,

    createOrder: (booking) =>
      client.orders.create({
        amount: booking.price.total * 100,
        currency: 'INR',
        receipt: booking.code,
        notes: { booking: booking.code, room: booking.roomName },
      }),

    // Proof that Razorpay, and not someone else, said this order was paid.
    signatureOk: (orderId, paymentId, signature) => same(sign(`${orderId}|${paymentId}`, keySecret), signature),
    webhookOk: (rawBody, signature) => Boolean(webhookSecret) && same(sign(rawBody, webhookSecret), signature),

    // Ask Razorpay what really happened: right order, right amount, money taken.
    async settle(booking, paymentId) {
      let payment = await client.payments.fetch(paymentId);
      const amount = booking.price.total * 100;
      if (payment.order_id !== booking.payment.orderId || payment.amount !== amount || payment.currency !== 'INR')
        throw Object.assign(new Error('This payment does not match the booking.'), { status: 400 });
      if (payment.status === 'authorized') {
        try {
          payment = await client.payments.capture(paymentId, amount, 'INR');
        } catch (e) {
          payment = await client.payments.fetch(paymentId);
          if (payment.status !== 'captured') throw e;
        } // the browser and the webhook can both ask at once
      }
      return payment.status === 'captured';
    },

    // Has someone already paid for this order? Asked before a held room is let go. No answer counts as "not that we know".
    async paidFor(orderId) {
      try {
        return (
          (await client.orders.fetchPayments(orderId)).items.find((p) => p.status === 'captured' || p.status === 'authorized')
            ?.id || null
        );
      } catch {
        return null;
      }
    },

    refund: (booking) =>
      client.payments.refund(booking.payment.paymentId, { amount: booking.price.total * 100, notes: { booking: booking.code } }),
  };
}

module.exports = { createPayments, sign };
