/* Starts everything: reads .env, opens the website, connects to MongoDB */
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

// The website opens first, then the database connects. If the database is slow or down, visitors still see the pages.
const server = createApp({ razorpay, jwtSecret, production }).listen(PORT, '0.0.0.0', (e) => {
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

// Render keeps its connections open and uses them again. Node closes them after 5 seconds, and that can show up as a 502.
server.keepAliveTimeout = 120e3;
server.headersTimeout = 125e3;

// Tries the database again every 5 seconds until it answers.
async function connect() {
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    console.log('Connected to MongoDB.');
    setInterval(() => expireOld().catch((e) => console.error(e.message)), 6e4); // let go of unpaid rooms every minute
  } catch (e) {
    console.error('Could not reach MongoDB. Check MONGODB_URI. Trying again in 5 seconds. ' + e.message);
    setTimeout(connect, 5000);
  }
}
connect();
