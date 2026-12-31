/* Makes an existing account an admin:  npm run make-admin -- you@example.com */
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { User } = require('./models');

(async () => {
  const email = String(process.argv[2] || '')
    .trim()
    .toLowerCase();
  if (!email) {
    console.log('Add the email, like this:  npm run make-admin -- you@example.com');
    return;
  }
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/coastal-escape');
  const user = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } });
  console.log(
    user
      ? `${email} is now an admin. Open /admin.html`
      : `No account uses ${email}. Sign up on the website first, then run this again.`,
  );
  await mongoose.disconnect();
})();
