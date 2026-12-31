# Coastal Escape

A website and booking system for an imagined beach resort near Malpe, Udupi. One site, five looks, day and night.

The resort, prices and free rooms are made up. Payments use Razorpay **Test Mode**, so no real money ever moves.

## Two ways to run it

**1. Just the design, no setup.** Open `public/index.html` with VS Code Live Server. The site runs as a demo and nothing is saved.

**2. The full site, with bookings, login and payments.** You need Node.js 22 or newer and MongoDB.

```
npm install
cp .env.example .env
npm start
```

Fill in `.env` before `npm start` (next section). Then open http://localhost:3000.

## Filling in .env

`.env` holds your secrets. It is already in `.gitignore`, so it will not go to GitHub. Never paste these values into a chat or a public place.

| Line | Where it comes from |
| --- | --- |
| `MONGODB_URI` | Keep the line as it is if MongoDB runs on your computer. For MongoDB Atlas: Connect, Drivers, copy the text that starts with `mongodb+srv://`, and put your database password in it. |
| `JWT_SECRET` | Any long random text. `.env.example` has a command that makes one. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay Dashboard, switch to **Test Mode**, then Account & Settings, API Keys. The ID starts with `rzp_test_`. The server refuses to start with a live key. |
| `RAZORPAY_WEBHOOK_SECRET` | Any text you make up. You type the same text in Razorpay when you add the webhook. |

No Razorpay keys yet? The site still works. Guests can only pick "Pay at the resort".

## Try a test payment

1. Pick a room, choose **Pay now**, fill in your details.
2. Razorpay's own window opens. Choose UPI and type `success@razorpay`. To see a payment fail, type `failure@razorpay`.
3. You get a booking code. Open **My stays**, type the code and your email, and you can cancel. A paid stay is refunded.

In the Razorpay Dashboard, turn on automatic capture (Account & Settings, Payment Capture).

## Make yourself the admin

Sign up on the website, then run this with the same email:

```
npm run make-admin -- you@example.com
```

Log in and open `/admin.html`. You can see every booking, cancel and refund, change a price, change how many rooms there are, or stop bookings for a room.

## Put it online with Render

1. Push this folder to GitHub. Check that `.env` is not in the list of files.
2. Render: New, Web Service, pick the repository. Build command `npm install`, start command `npm start`.
3. Under Environment, add the same lines as your `.env` (without `PORT`), and add `NODE_ENV` = `production`.
4. In Atlas, open Network Access and allow Render to connect.
5. In Razorpay Test Mode, add a webhook: `https://YOUR-SITE.onrender.com/api/payments/webhook`, with your webhook secret and the event `payment.captured`. It cannot point to localhost, so do this after the site is online.

## Day and night

The page opens in daylight. **Scroll down** and the sunset wave rises from the bottom of the window until the page is night. Scroll back up and the day comes down again.

You can also **swipe sideways** anywhere on the page to choose for yourself:

- **Phone:** one finger, left or right.
- **Trackpad:** two fingers, left or right. On this page that replaces the browser's swipe to go back.
- **Mouse:** hold the button on the front photo or an empty area, and drag.

The page flows from day to night under your finger. Let go early and it springs back. On a first visit, a small sliver looks in from the side to show that you can swipe. People who cannot swipe can press Tab twice, then Enter.

If you swipe, scrolling leaves your choice alone until you go back to the top. People who ask their device for less motion do not get the wave, and the page stays in daylight unless they change it.

The code is in parts 6, 7 and 8 of `public/js/motion.js`. `shape()` draws the wave, `flow()` moves it, and the browser's View Transitions show both pages at once. `nightfall()` sets how far down the night starts, and `stretch()` sets how much scrolling it takes. To change the sunset colours, edit the three `stop-color` values there.

## How the important parts work

**Prices are worked out on the server.** The page shows a total, but the server works it out again from its own prices. Changing the number in the browser does nothing.

**Two people cannot book the last room.** Every room type has one small record per night that counts booked rooms. The server adds one only if there is still space, in a single step (`server/bookings.js`).

**Paying online**

1. The server holds the room for 15 minutes and asks Razorpay for an order.
2. Razorpay's window takes the payment. Card details never touch this site.
3. Razorpay sends back a signature. The server makes the same signature with the secret key and compares them. It also asks Razorpay if the amount is right.
4. Only then does the booking become confirmed. If the guest closes the browser too early, the webhook does the same job.
5. When the 15 minutes end, the server asks Razorpay one last time if the guest paid. If not, the room is free again.

**Passwords** are stored scrambled with bcrypt. The login sits in a cookie that page scripts cannot read.

## Where things are

```
public/index.html      the page
public/admin.html      the admin page
public/css/base.css    layout shared by every look
public/css/looks.css   the five looks: colours, fonts, shapes
public/css/night.css   night colours, and the sunset wave you see while swiping
public/css/motion.css  all the animation
public/js/resort.js    rooms, prices, places, photos: change words here
public/js/rules.js     price and date rules, used by the page and the server
public/js/config.js    demo or live: the server sends its own copy that says live
public/js/dates.js     the calendar and the guest box
public/js/photos.js    photo sliders and the full-screen viewer
public/js/admin.js     the admin page, with css/admin.css
public/js/looks.js     changes the look and remembers it
public/js/motion.js    ripples, growing photos, the day and night swipe
public/js/booking.js   rooms, room pages, the booking summary
public/js/live.js      talks to the server: booking, Razorpay, My stays
server/                the server: models, bookings, payments, login, admin
test/                  22 checks on the server
```

## Change the colours or fonts

Open `public/css/looks.css`. Each look starts with a list like this:

```
[data-look=classic]{
  --ivory:#f6f3ec; ...
```

Change the value there and the whole look follows. Night colours are in `night.css`, in the same style.

## Run the checks

```
npm test
```

This needs MongoDB running on your computer. It uses a separate database and a pretend Razorpay, so it needs no keys.

## Photos and fonts

Photo credits are in `public/images/CREDITS.md` and at the bottom of the page. Fonts are open licence, from Google Fonts: Libre Caslon Condensed, Jost, Halant, Mukta, Google Sans Flex, Rozha One, Tiro Kannada and Archivo.
