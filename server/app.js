/* Puts the server together: safety headers, the API, then the website files */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const { createAuth } = require('./auth');
const { createPayments } = require('./payments');
const { createRoutes, createWebhook } = require('./routes');
const { createAdmin } = require('./admin');

const PUBLIC = path.join(__dirname, '..', 'public');

const PAGE = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

// The page has two tiny scripts inside it. The browser may run those two and nothing else that is written into the page.
const ownScripts = () =>
  [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`,
  );

function createApp({ razorpay, jwtSecret, production = false, maxTries = 30 }) {
  const app = express();
  const payments = createPayments(razorpay);
  const limit = rateLimit({
    windowMs: 10 * 6e4,
    limit: maxTries,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many tries. Please wait a few minutes.' },
  });
  const auth = createAuth({ jwtSecret, secure: production, limit });

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render sits in front of the server
  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // banks open in a small window during payment
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.razorpay.com', ...ownScripts()],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https://*.razorpay.com'],
          connectSrc: ["'self'", 'https://*.razorpay.com'],
          frameSrc: ['https://*.razorpay.com'],
          formAction: ["'self'", 'https://*.razorpay.com'],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
    }),
  );

  app.use(compression()); // sends text files zipped, about a quarter of the size

  // No database yet: say so at once, so nobody waits on a page that cannot answer.
  app.use('/api', (req, res, next) =>
    mongoose.connection.readyState === 1
      ? next()
      : res.status(503).set('Cache-Control', 'no-store').json({ error: 'Our booking desk is just waking up. Please try again in a minute.' }),
  );

  app.post('/api/payments/webhook', ...createWebhook({ payments }));
  app.use('/api', express.json({ limit: '20kb' }), cookieParser(), auth.who, (req, res, next) => {
    req.body ??= {};
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', auth.router);
  app.use('/api/admin', auth.mustBeAdmin, createAdmin({ payments }));
  app.use('/api', createRoutes({ payments, auth, limit }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // A shared link shows a picture. Its address must be a full one, and only the server knows where it is running.
  app.get(['/', '/index.html'], (req, res) =>
    res
      .set('Cache-Control', 'no-cache')
      .type('html')
      .send(
        PAGE.replace(
          'content="images/share.jpg"',
          `content="${req.protocol}://${encodeURI(req.get('host') || '')}/images/share.jpg"`,
        ),
      ),
  );
  app.get('/health', (req, res) => res.json({ ok: true }));
  app.get('/js/config.js', (req, res) => res.type('js').set('Cache-Control', 'no-cache').send('const LIVE = true;\n'));
  app.use(
    express.static(PUBLIC, {
      setHeaders: (res, file) => res.set('Cache-Control', /\.(webp|woff2)$/.test(file) ? 'public, max-age=2592000' : 'no-cache'),
    }),
  );

  // Known problems get their own message. Anything unexpected is logged here and stays private.
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500 && !err.status) console.error(err);
    if (res.headersSent) return next(err);
    res
      .status(status)
      .json({
        error:
          err.status && err.expose !== true
            ? err.message
            : status < 500
              ? 'The request could not be read.'
              : 'Something went wrong. Please try again.',
      });
  });
  return app;
}
module.exports = { createApp };
