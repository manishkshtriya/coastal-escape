/* Starts everything: reads .env, connects to MongoDB, opens the website */
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const { createApp } = require('./app');
const { expireOld } = require('./bookings');

const {
  MONGODB_URI = 'mongodb://127.0.0.1:27017/coastal-escape',
  RAZORPAY_KEY_ID: keyId,
  RAZORPAY_KEY_SECRET: keySecret,
  RAZORPAY_WEBHOOK_SECRET: webhookSecret,
  PORT = 3000,
} = process.env;
const production = process.env.NODE_ENV === 'production';
const stop = (message) => {
  console.error('\nStopped: ' + message + '\n');
  process.exit(1);
};

if (keyId && !keyId.startsWith('rzp_test_'))
  stop('use Razorpay TEST keys (they start with rzp_test_). The resort is imagined, so it must never take real money.');
if (production && !process.env.JWT_SECRET) stop('set JWT_SECRET first. See .env.example.');
const jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

const razorpay =
  keyId && keySecret ? { client: new Razorpay({ key_id: keyId, key_secret: keySecret }), keyId, keySecret, webhookSecret } : {};

mongoose
  .connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
  .then(() => {
    createApp({ razorpay, jwtSecret, production }).listen(PORT, (e) => {
      if (e)
        return stop(
          e.code === 'EADDRINUSE'
            ? `port ${PORT} is already in use. Close the other program, or set PORT to another number in .env.`
            : e.message,
        );
      console.log(`Coastal Escape is open at http://localhost:${PORT}`);
      if (!razorpay.client) console.log('Razorpay keys are missing, so guests can only choose to pay at the resort.');
      else if (!webhookSecret) console.log('RAZORPAY_WEBHOOK_SECRET is missing, so Razorpay cannot send payment updates yet.');
      if (!process.env.JWT_SECRET) console.log('JWT_SECRET is missing, so everyone is logged out when the server restarts.');
    });
    setInterval(() => expireOld().catch((e) => console.error(e.message)), 6e4); // let go of unpaid rooms every minute
  })
  .catch((e) => stop('could not reach MongoDB. Check MONGODB_URI. ' + e.message));
