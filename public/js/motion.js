/* Motion, in the style of Google's Material Design.
   1 sections arriving, 2 ripples, 3 the pill in the switcher, 4 photos that grow into pages,
   5 changing the look, 6 the wave between day and night, 7 swiping, 8 scrolling into the night.
   calm() is true for people who ask their device for less motion. Then changes simply happen. */

const LAND = 'cubic-bezier(.2,0,0,1)';
const canMorph = () => Boolean(document.startViewTransition) && !calm();

/* ---------- 1. Sections arriving ----------
   Only things below the first screen are hidden, and each one is shown as soon as you reach it. */
function watchArrivals() {
  if (calm() || !('IntersectionObserver' in window)) return;
  const seen = new IntersectionObserver(
    (all) =>
      all.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return;
        seen.unobserve(target);
        target.classList.add('in');
        setTimeout(() => target.classList.remove('rv', 'rv-title', 'rv-photo', 'in'), 1700); // back to normal afterwards
      }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  // Measure everything first, then change it. Mixing the two makes the browser work out the page again each time.
  const list = [];
  const add = (selector, name, perRow = 1) =>
    document.querySelectorAll(selector).forEach((el) => {
      if (el.getBoundingClientRect().top >= innerHeight)
        list.push([el, name, [...el.parentElement.children].indexOf(el) % perRow]);
    });
  add('main h2', 'rv-title');
  add('.about-pic, .dining-pic, .room .slides, .place-list .photo, .dishes .photo', 'rv-photo');
  add(
    '.about-text, .room-text, .dining-text p, .reviews > *, .contact-text > :not(h2), .map, .places-head .kn, .bar .tools',
    'rv',
  );
  add('.about-facts > div, .benefits li, .mosaic li, .qa details', 'rv', 4);
  list.forEach(([el, name, i]) => {
    el.style.setProperty('--i', i);
    el.classList.add(name);
    seen.observe(el);
  });
}

/* A number or a few words that change: the new ones slide in. */
function setText(el, text) {
  if (el.textContent === String(text)) return;
  const first = el.textContent === '';
  el.textContent = text;
  if (!first && !calm()) el.animate([{ opacity: 0, transform: 'translateY(.7em)' }, {}], { duration: 380, easing: LAND });
}

/* ---------- 2. Ripples start under your finger ---------- */
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.btn, .seg, .arrow, .full, .step button, [data-day], .dock [data-set]');
  if (!el || el.disabled || calm()) return;
  const box = el.getBoundingClientRect(),
    x = e.clientX - box.left,
    y = e.clientY - box.top;
  const size = 2 * Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
  dot.addEventListener('animationend', () => dot.remove());
  el.append(dot);
});

/* The soft highlight in the booking bar glides to the part you point at, or reach with the keyboard */
const search = $('search'),
  lit = search.querySelector('.lit');
function light(e) {
  const seg = e.type !== 'pointerleave' && e.type !== 'focusout' && e.pointerType !== 'touch' && e.target.closest('.seg');
  if (seg) {
    lit.classList.toggle('glide', search.classList.contains('on')); // the first time it simply appears
    for (const [name, value] of [
      ['--lx', seg.offsetLeft],
      ['--ly', seg.offsetTop],
      ['--lw', seg.offsetWidth],
      ['--lh', seg.offsetHeight],
    ])
      lit.style.setProperty(name, value + 'px');
  }
  search.classList.toggle('on', Boolean(seg));
}
['pointerover', 'pointerleave', 'focusin', 'focusout'].forEach((type) => search.addEventListener(type, light));

/* ---------- 3. The pill in the switcher ---------- */
const bar = document.querySelector('.dock');
function movePill() {
  const on = bar.querySelector('[aria-pressed=true]');
  if (!on.offsetWidth) return bar.classList.remove('pill');
  bar.style.setProperty('--pill-x', on.offsetLeft + 'px');
  bar.style.setProperty('--pill-w', on.offsetWidth + 'px');
  bar.classList.add('pill');
}
addEventListener('resize', movePill);

// The switcher steps aside while it would cover a button in the booking bar.
const controls = search.querySelectorAll('.seg, .btn');
function clearBar() {
  const half = bar.offsetWidth / 2 + 6,
    top = innerHeight - bar.offsetHeight - 20;
  const covers = (box) =>
    box.bottom > top && box.top < innerHeight && box.right > innerWidth / 2 - half && box.left < innerWidth / 2 + half;
  bar.classList.toggle(
    'away',
    [...controls].some((el) => covers(el.getBoundingClientRect())),
  );
}
addEventListener('scroll', clearBar, { passive: true });
addEventListener('resize', clearBar);
addEventListener('load', clearBar);
document.fonts.ready.then(movePill);

/* ---------- 4. A photo grows into a page ----------
   The browser takes a picture before and after "change", and moves the photo from one place to the other. */
function morph(from, change, findTarget) {
  if (!canMorph() || !from || from.getBoundingClientRect().bottom < 0 || from.getBoundingClientRect().top > innerHeight) {
    change();
    return;
  }
  from.style.viewTransitionName = 'photo';
  root.dataset.vt = 'open';
  let target;
  const t = document.startViewTransition(() => {
    from.style.viewTransitionName = '';
    change();
    target = findTarget();
    if (target) target.style.viewTransitionName = 'photo';
  });
  t.finished.finally(() => {
    if (target) target.style.viewTransitionName = '';
    delete root.dataset.vt;
  });
}

// Closing: the photo shrinks back to where it came from, if that place is still on the screen.
function closeDialog(d) {
  const home = d.home,
    box = home?.isConnected && home.getBoundingClientRect();
  d.home = null;
  if (box && box.width && box.bottom > 80 && box.top < innerHeight - 80)
    morph(
      d.querySelector('.slides, img'),
      () => d.close(),
      () => home,
    );
  else d.close();
}

/* ---------- 5. A new look spreads out from the button you pressed ---------- */
function spread(from, change) {
  const swap = () => {
    change();
    movePill();
    clearBar();
  };
  if (!canMorph()) return swap();
  const box = (from || bar).getBoundingClientRect();
  root.style.setProperty('--x', box.left + box.width / 2 + 'px');
  root.style.setProperty('--y', box.top + box.height / 2 + 'px');
  root.dataset.vt = 'look';
  document.startViewTransition(swap).finished.finally(() => {
    delete root.dataset.vt;
  });
}

/* ---------- 6. The wave between day and night ----------
   The other page flows in with a band of sunset in front of it. Swiping (part 7) and scrolling (part 8) both move this wave. */
const other = () => (root.dataset.mode === 'dark' ? 'light' : 'dark');

// Load the other photo early, so it is there when you swipe.
let ready = '';
function loadOther() {
  const name = heroName(root.dataset.look, other());
  if (ready === name) return;
  ready = name;
  const early = new Image();
  if (matchMedia('(max-width: 700px)').matches) early.src = `images/hero-${name}-m.webp`;
  else {
    early.sizes = heroSizes(root.dataset.look); // the same choice as the real photo, so nothing is loaded twice
    early.srcset = heroWide(name);
  }
}

document.body.insertAdjacentHTML(
  'beforeend',
  `<div class="wave" aria-hidden="true"><svg>
  <linearGradient id="dusk" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100%"><stop stop-color="#5b4a9e"/><stop offset=".45" stop-color="#e2607c"/><stop offset="1" stop-color="#ffb85c"/></linearGradient>
  <path class="far"/><path class="band"/><path class="glow"/><path class="rim"/></svg><p></p></div>`,
);
const wave = document.querySelector('.wave');
const [far, band, glow, rim] = wave.querySelectorAll('path');

/* The edge is a line that is pulled into a wave.
   way: the direction it travels. tip: how far the wave has come. base: how far the rest of the line has come.
   spot: where along the line the wave is highest, next to your finger or pointer. */
const edge = {
  way: 'right',
  tip: 0,
  base: 0,
  spot: 0,
  goalTip: 0,
  goalBase: 0,
  goalSpot: 0,
  quick: 45,
  slow: 150,
  moving: false,
};
const upright = () => edge.way === 'up' || edge.way === 'down';
const distance = () => (upright() ? innerHeight : innerWidth); // how far the wave has to go

function shape(base, tip) {
  const { way, spot: s } = edge,
    tall = upright(),
    reach = tall ? Math.max(innerWidth * 0.5, 260) : Math.min(innerHeight * 0.6, 440);
  const end = 2 * Math.max(screen.width, screen.height),
    far = way === 'right' || way === 'down' ? (n) => n : (n) => distance() - n;
  const at = (n, along) => (tall ? [along, far(n)] : [far(n), along]).map((v) => v.toFixed(1)).join(' ');
  return `M${at(-200, -end)}L${at(base, -end)}L${at(base, s - reach)}C${at(base, s - reach * 0.5)} ${at(tip, s - reach * 0.42)} ${at(tip, s)}C${at(tip, s + reach * 0.42)} ${at(base, s + reach * 0.5)} ${at(base, s + reach)}L${at(base, end)}L${at(-200, end)}Z`;
}

const pin = (anim, name, value) => anim?.effect.setKeyframes({ [name]: [value, value] }); // sets one value on a part of the transition
function drawEdge() {
  const inner = shape(edge.base, edge.tip),
    gap = Math.max(0, Math.min(1, edge.tip / 160));
  far.setAttribute('d', inner);
  glow.setAttribute('d', inner);
  rim.setAttribute('d', inner);
  band.setAttribute('d', inner + shape(edge.base + 14 * gap, edge.tip + 46 * gap));
  pin(wipe?.anim, 'clipPath', `path("${inner}")`);
  wipe?.also?.();
}

// Runs while anything moves. The tip chases your finger and the rest of the line follows a little later, like water.
let before = 0;
function flow(now) {
  const passed = Math.min(50, now - before),
    near = (time) => 1 - Math.exp(-passed / time);
  before = now;
  edge.tip += (edge.goalTip - edge.tip) * near(edge.quick);
  edge.base += (edge.goalBase - edge.base) * near(edge.slow);
  edge.spot += (edge.goalSpot - edge.spot) * near(90);
  wipe?.keepUp?.();
  drawEdge();
  if (edge.after?.()) {
    edge.moving = false;
    edge.after = null;
  } else requestAnimationFrame(flow);
}
function move() {
  if (edge.moving) return;
  edge.moving = true;
  before = performance.now();
  requestAnimationFrame(flow);
}

let wipe = null; // the change that is happening now
let byScroll = false; // true when it is night because you scrolled down

function startWipe(way, spot) {
  endPeek(true);
  const from = root.dataset.mode,
    to = other();
  const w = (wipe = { held: true });
  const scrolling = way === 'up' || way === 'down';
  Object.assign(edge, { way, tip: 0, base: 0, spot, goalTip: 0, goalBase: 0, goalSpot: spot, quick: 45, slow: 150 });
  loadOther();
  if (!scrolling) {
    getSelection()?.removeAllRanges();
    root.classList.add('wiping');
  }

  const done = () => {
    paint(root.dataset.look, w.kept ? to : from);
    if (w.kept) {
      byScroll = scrolling && to === 'dark';
      if (!scrolling) {
        keep('ce-swiped', 1);
        armed = scrollY < nightfall();
      }
    }
    wave.classList.remove('on');
    root.classList.remove('wiping');
    [w.anim, ...(w.others || [])].forEach((a) => a?.finish());
    wipe = null;
    loadOther();
  };

  if (canMorph()) {
    const kind = (root.dataset.vt = scrolling ? 'dusk' : 'mode');
    const t = document.startViewTransition(() => {
      if (wipe !== w) return;
      w.top = scrollY;
      paint(root.dataset.look, to);
      wave.dataset.to = to;
      wave.classList.add('on');
    });
    t.ready
      .then(() => {
        const part = (name, style) => {
          const a = root.animate(style, { duration: 1000, fill: 'both', pseudoElement: `::view-transition-${name}` });
          a.pause();
          return a;
        };
        w.anim = part('new(root)', { clipPath: ['inset(0 100% 0 0)', 'inset(0 100% 0 0)'] });
        if (scrolling) {
          // The page you are leaving is a picture, so it is moved along with the scroll. The header and the switcher change as the wave passes them.
          const old = part('old(root)', { transform: ['none', 'none'] }),
            bars = ['new(top)', 'new(dock)'].map((name) => part(name, { opacity: [0, 0] }));
          w.others = [old, ...bars];
          w.keepUp = () => {
            // the wave may never be behind the scroll, or a gap would show
            const gap = w.still ? 0 : way === 'up' ? scrollY - w.top : w.top - scrollY;
            if (gap <= 0) return;
            edge.base = Math.max(edge.base, gap + 6);
            edge.tip = Math.max(edge.tip, gap + 6 + Math.min(70, gap * 0.6));
          };
          w.also = () => {
            if (!w.still) pin(old, 'transform', `translateY(${w.top - scrollY}px)`);
            const passed = (n) => Math.max(0, Math.min(1, (edge.tip - n) / 90));
            pin(bars[0], 'opacity', passed(way === 'up' ? innerHeight - 110 : 0));
            pin(bars[1], 'opacity', passed(way === 'up' ? 0 : innerHeight - 110));
          };
        }
        edge.after = () => {
          if (w.held || !(w.kept ? edge.base > Math.min(distance() + 3, edge.goalBase - 40) : edge.tip < 1.5)) return false;
          done();
          return true;
        };
        move();
      })
      .catch(() => {
        w.plain = true;
        if (!w.held) done();
      });
    w.shot = t;
    t.finished.finally(() => {
      if (root.dataset.vt === kind) delete root.dataset.vt;
      // You were back at the top before the night had finished arriving: bring the day back.
      if (!wipe && byScroll && !root.dataset.vt && scrollY < nightfall() && !document.querySelector('dialog[open]'))
        Object.assign(startWipe('down', innerWidth * 0.62), { still: true }).letGo(true);
    });
  } else w.plain = true; // older browsers, and people who asked for less motion: the colours simply change when you let go

  // "reach" is how far the wave should come, "pull" is how far you have moved.
  w.follow = (reach, pull, spot) => {
    edge.goalTip = Math.max(0, reach * Math.min(1, pull / 80));
    edge.goalBase = edge.goalTip * 0.72 - 40;
    edge.goalSpot = spot;
  };
  w.letGo = (kept) => {
    Object.assign(w, { held: false, kept });
    const goal = kept ? distance() * 1.3 + 60 : -30;
    Object.assign(edge, {
      goalTip: goal,
      goalBase: goal,
      quick: kept ? (scrolling ? 280 : 190) : 130,
      slow: kept ? (scrolling ? 400 : 290) : 100,
    });
    if (w.plain) done();
  };
  return w;
}

/* ---------- 7. Swiping ----------
   Swipe sideways anywhere on the page: a finger on a phone, two fingers on a trackpad, or press and drag with a mouse.
   The edge stays under your finger. */

// Zoomed in with two fingers: then one finger moves the page sideways, as usual.
const zoomed = () => (window.visualViewport?.scale || 1) > 1.02;
window.visualViewport?.addEventListener('resize', () => root.classList.toggle('zoomed', zoomed()));

// A tap while the wave is on the screen lands on a picture of the page. End the picture and pass the tap on.
addEventListener('click', (e) => {
  if (e.target !== root || !wipe?.shot) return;
  if (wipe.held) wipe.letGo(true);
  edge.tip = edge.base = edge.goalBase; // the wave is over
  wipe.shot.skipTransition();
  requestAnimationFrame(() =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest('a, button, summary, label, input, select')?.click(),
  );
});

// Places where a sideways move already means something else.
const free = (el, mouse) => {
  if (wipe || zoomed() || !el.closest || document.querySelector('dialog[open]') || el.closest('input, select, textarea, .slides'))
    return false;
  if (!mouse) return true;
  if (el.closest('a, button, summary, label')) return false;
  return Boolean(el.closest('.hero')) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()); // so words can still be selected
};

// A finger, or a mouse with the button held down
let press = null;
addEventListener('pointerdown', (e) => {
  endPeek();
  const mouse = e.pointerType === 'mouse',
    side = Math.min(e.clientX, innerWidth - e.clientX);
  press =
    e.isPrimary && e.button === 0 && e.clientX < root.clientWidth && (mouse || side > 18) && free(e.target, mouse)
      ? { x: e.clientX, y: e.clientY, last: e.clientX, time: e.timeStamp, speed: 0 }
      : null;
});
addEventListener('pointermove', (e) => {
  if (!press || !e.isPrimary) return;
  const dx = e.clientX - press.x,
    dy = e.clientY - press.y;
  if (!press.side) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
    if (Math.abs(dy) > Math.abs(dx)) {
      press = null;
      return;
    } // that is scrolling
    press.side = Math.sign(dx);
    startWipe(press.side > 0 ? 'right' : 'left', e.clientY);
  }
  const passed = e.timeStamp - press.time;
  if (passed > 0) press.speed = 0.6 * press.speed + 0.4 * ((e.clientX - press.last) / passed) * press.side;
  press.last = e.clientX;
  press.time = e.timeStamp;
  press.pull = dx * press.side;
  wipe?.follow(press.side > 0 ? e.clientX : innerWidth - e.clientX, press.pull, e.clientY);
});
const letGo = (e) => {
  const p = press;
  press = null;
  if (!p?.side || !wipe?.held) return;
  const fast = e.timeStamp - p.time < 80 ? p.speed : 0;
  wipe.letGo(e.type === 'pointerup' && (fast > 0.45 || (p.pull > Math.min(150, innerWidth * 0.24) && fast > -0.3)));
};
addEventListener('pointerup', letGo);
addEventListener('pointercancel', letGo);
addEventListener('dragstart', (e) => {
  if (press) e.preventDefault();
});

// Two fingers on a trackpad
let pan = null,
  rest;
addEventListener(
  'wheel',
  (e) => {
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.3;
    if (!pan && (!sideways || e.ctrlKey || !free(e.target))) return;
    e.preventDefault(); // or the browser would go back a page
    clearTimeout(rest);
    rest = setTimeout(() => {
      if (pan.wipe?.held) pan.wipe.letGo(pan.pull > innerWidth * 0.14);
      pan = null;
    }, 180);
    pan ??= { sum: 0, y: e.clientY };
    if (pan.wipe && !pan.wipe.held) return; // fingers are up and the trackpad is still gliding
    pan.sum -= e.deltaX * (e.deltaMode ? 16 : 1);
    if (!pan.wipe) {
      if (Math.abs(pan.sum) < 16) return;
      pan.side = Math.sign(pan.sum);
      pan.wipe = startWipe(pan.side > 0 ? 'right' : 'left', e.clientY);
    }
    pan.pull = pan.sum * pan.side;
    pan.wipe.follow(pan.pull * 1.7, pan.pull, e.clientY);
    if (pan.pull > innerWidth * 0.32) pan.wipe.letGo(true);
  },
  { passive: false },
);

// For keyboards and screen readers: press Tab twice when the page opens
$('flip').addEventListener('click', () => {
  if (!wipe) startWipe('right', innerHeight * 0.45).letGo(true);
});

/* ---------- 8. Scrolling into the night ----------
   The page opens in daylight. A little after the first screen, scrolling down lifts the wave from the bottom of the window
   and the page turns to night. Scrolling back up brings the day down again from the top.
   If you swipe to pick day or night yourself, scrolling leaves it alone until you go back to the top. */
const nightfall = () => innerHeight * 1.05; // how far down the night starts
const stretch = () => innerHeight * 0.75; // how much scrolling the wave takes
let armed = true,
  lastY = scrollY,
  pointerX = null,
  scrollRest;
addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'mouse') pointerX = e.clientX;
  },
  { passive: true },
);

// You stopped scrolling half way, so the wave finishes by itself.
function settleSoon() {
  clearTimeout(scrollRest);
  scrollRest = setTimeout(() => {
    if (wipe?.from === undefined || !wipe.held) return;
    if (wipe.anim || wipe.plain) wipe.letGo(true);
    else settleSoon(); // not on the screen yet: wait a little longer
  }, 240);
}

addEventListener(
  'scroll',
  () => {
    const y = scrollY,
      before = lastY,
      down = y > before,
      w = wipe;
    lastY = y;
    if (y < nightfall()) armed = true;
    if (calm()) return;
    const spot = pointerX ?? innerWidth * 0.62;
    if (!w) {
      if (root.dataset.vt || press || document.querySelector('dialog[open]')) return;
      const night = root.dataset.mode === 'dark';
      const way =
        down && !night && armed && y > nightfall()
          ? 'up'
          : !down && night && byScroll && y < nightfall() + stretch()
            ? 'down'
            : '';
      if (!way) return;
      Object.assign(startWipe(way, spot), { from: before, still: Math.abs(y - before) > innerHeight * 0.8 }); // still: a jump, not a scroll
      if (wipe?.plain) return wipe.letGo(true);
    } else if (w.from === undefined || !w.held) return;
    const moved = edge.way === 'up' ? y - wipe.from : wipe.from - y,
      part = moved / stretch();
    if (moved <= 0) {
      // you went back to where it started, so nothing changes
      edge.tip = edge.base = 0;
      return wipe.letGo(false);
    }
    wipe.follow(part * innerHeight * 1.2 + 30, moved + 40, spot);
    if (part >= 1) return wipe.letGo(true);
    settleSoon();
  },
  { passive: true },
);

// Reloaded further down the page? Then it is already night.
addEventListener('load', () => {
  if (!calm() && scrollY > nightfall() + stretch()) {
    byScroll = true;
    paint(root.dataset.look, 'dark');
  }
});

/* On a first visit, a sliver of the other page looks in from the side to show that you can swipe. */
let peeking = false;
function peek() {
  let known = calm() || !canMorph();
  try {
    known ||= localStorage.getItem('ce-swiped') || sessionStorage.getItem('ce-peek');
    sessionStorage.setItem('ce-peek', 1);
  } catch (e) {}
  if (known || wipe || press || scrollY > 60 || document.hidden || document.querySelector('dialog[open]')) return;
  const y = innerHeight * 0.44,
    wide = Math.min(230, innerWidth * 0.3),
    note = wave.querySelector('p');
  note.textContent = `Swipe for ${other() === 'dark' ? 'night' : 'day'}`;
  note.style.top = y + 'px';
  wave.dataset.to = other();
  wave.classList.add('on', 'peek');
  peeking = true;
  Object.assign(edge, {
    way: 'right',
    tip: 0,
    base: -40,
    spot: y,
    goalTip: wide,
    goalBase: wide * 0.12,
    goalSpot: y,
    quick: 210,
    slow: 260,
    after: () => {
      if (peeking || edge.tip > 1.5) return false;
      wave.classList.remove('on');
      return true;
    },
  });
  move();
  setTimeout(endPeek, 3200);
}
function endPeek(now) {
  if (!peeking) return;
  peeking = false;
  wave.classList.remove('peek');
  if (now === true) {
    edge.after = null;
    edge.tip = 0;
    wave.classList.remove('on');
  } else Object.assign(edge, { goalTip: -20, goalBase: -60, quick: 150, slow: 120 });
}
addEventListener('scroll', () => endPeek(), { passive: true });
addEventListener('keydown', () => endPeek());

addEventListener('load', () => {
  watchArrivals();
  (window.requestIdleCallback || setTimeout)(loadOther);
  setTimeout(peek, 3000);
});
