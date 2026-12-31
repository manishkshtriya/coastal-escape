/* Accounts: sign up, log in, log out. The login is kept in a cookie that page scripts cannot read. */
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Router } = require('express');
const { User } = require('./models');
const { problem } = require('./bookings');
const { text, email } = require('./clean');

const DAY = 864e5;
const NOBODY = bcrypt.hashSync('nobody', 10); // compared when the email is unknown, so both answers take the same time
const publicUser = (u) => (u ? { name: u.name, email: u.email, admin: u.role === 'admin' } : null);

function createAuth({ jwtSecret, secure, limit }) {
  const router = Router();
  const cookie = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  const logIn = (res, user) => {
    res.cookie('session', jwt.sign({ id: user._id }, jwtSecret, { expiresIn: '7d' }), { ...cookie, maxAge: 7 * DAY });
    res.json({ user: publicUser(user) });
  };

  // Runs on every request. Fills req.user when someone is logged in.
  async function who(req, res, next) {
    let id = null;
    try {
      id = jwt.verify(req.cookies.session, jwtSecret, { algorithms: ['HS256'] }).id;
    } catch {
      /* no login, or an old one */
    }
    req.user = id && (await User.findById(id));
    next();
  }
  const mustLogIn = (req, res, next) => next(req.user ? undefined : problem(401, 'Please log in first.'));
  const mustBeAdmin = (req, res, next) =>
    next(req.user?.role === 'admin' ? undefined : problem(req.user ? 403 : 401, 'Only the resort team can do this.'));

  router.post('/signup', limit, async (req, res) => {
    const name = text(req.body.name, 80),
      mail = email(req.body.email),
      password = String(req.body.password || '');
    if (!name) throw problem(400, 'Enter your name.');
    if (password.length < 8 || Buffer.byteLength(password) > 72) throw problem(400, 'Use a password of 8 to 72 characters.');
    if (await User.exists({ email: mail })) throw problem(409, 'There is already an account with this email. Log in instead.');
    try {
      logIn(res, await User.create({ name, email: mail, password: await bcrypt.hash(password, 10) }));
    } catch (e) {
      throw e.code === 11000 ? problem(409, 'There is already an account with this email. Log in instead.') : e;
    }
  });
  router.post('/login', limit, async (req, res) => {
    const user = await User.findOne({ email: email(req.body.email) });
    const ok = await bcrypt.compare(String(req.body.password || ''), user?.password || NOBODY);
    if (!user || !ok) throw problem(401, 'That email and password do not match.');
    logIn(res, user);
  });
  router.post('/logout', (req, res) => {
    res.clearCookie('session', cookie);
    res.json({ user: null });
  });

  return { router, who, mustLogIn, mustBeAdmin, publicUser };
}
module.exports = { createAuth };
