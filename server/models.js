/* What is saved in MongoDB */
const mongoose = require('mongoose');
const { Schema, model, trusted } = mongoose;
mongoose.set('sanitizeFilter', true); // a guest cannot slip database commands into a search. Our own are marked trusted()

const User = model(
  'User',
  new Schema(
    {
      name: { type: String, required: true },
      email: { type: String, required: true, unique: true },
      password: { type: String, required: true }, // scrambled, never the real password
      role: { type: String, enum: ['guest', 'admin'], default: 'guest' },
    },
    { timestamps: true },
  ),
);

/* Only the values an admin can change. Everything else about a room is in public/js/resort.js. */
const RoomSetting = model(
  'RoomSetting',
  new Schema({
    _id: String,
    price: Number,
    count: Number,
    closed: Boolean,
  }),
);

/* One small record per room per night, with how many are booked. This is what stops double bookings. */
const Night = model(
  'Night',
  new Schema({
    _id: String,
    room: String,
    date: { type: String, index: true },
    booked: { type: Number, default: 0 },
  }),
);

/* status: held       room kept for a few minutes while the guest pays
           confirmed  booked
           expired    the guest did not pay in time, or let the room go
           late       paid after it expired, being looked at
           cancelled  cancelled by the guest or the resort */
const Booking = model(
  'Booking',
  new Schema(
    {
      code: { type: String, unique: true },
      user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
      guest: { name: String, email: String, phone: String },
      room: String,
      roomName: String,
      in: String,
      out: String,
      adults: Number,
      kids: Number,
      rooms: Number,
      price: {
        nights: Number,
        full: Number,
        off: Number,
        extras: [{ _id: false, id: String, name: String, cost: Number }],
        stayTotal: Number,
        total: Number,
      },
      pay: { type: String, enum: ['now', 'resort'] },
      status: { type: String, enum: ['held', 'confirmed', 'expired', 'late', 'cancelled'], index: true },
      holdUntil: Date,
      payment: {
        orderId: { type: String, index: true },
        paymentId: String,
        refundId: String,
        status: { type: String, enum: ['none', 'waiting', 'paid', 'refunding', 'refunded', 'refund-due'], default: 'none' },
      },
    },
    { timestamps: true },
  ).index({ createdAt: -1 }),
);

/* Razorpay can send the same message twice, so we remember the ones we have handled. */
const WebhookEvent = model('WebhookEvent', new Schema({ _id: String, at: { type: Date, default: Date.now, expires: '30d' } }));

module.exports = { trusted, User, RoomSetting, Night, Booking, WebhookEvent };
