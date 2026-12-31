/* Photos: one helper that writes an image, one carousel, one fullscreen viewer.
   The room cards, the room page and the gallery all reuse these. */

/* "sizes" tells the browser how wide the photo will be, so it can pick the right file.
   Phones have very sharp screens and would pick the biggest file, so we say 62vw instead of 100vw. It looks the same and loads twice as fast.
   later = true keeps the photo waiting: only its address is written down, in data-src. startSlides loads it. */
const photo = (name, alt, sizes, later = false) => {
  const wait = later ? 'data-' : '';
  return `<img ${wait}src="images/${name}-1200.webp" ${wait}srcset="images/${name}-600.webp 600w, images/${name}-800.webp 800w, images/${name}-1200.webp 1200w" sizes="${sizes}" width="1200" height="800" loading="lazy" decoding="async" alt="${alt}">`;
};

const ARROW = {
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4l8 8-8 8"/></svg>',
};

/* ---------- Carousel: a row of photos that also swipes on a phone ---------- */

// The cards are wide in one look and small in another. "auto" measures the real width. Older browsers skip that word and read the rest.
const slides = (photos, name, sizes, fit = matchMedia('(max-width: 700px)').matches ? '62vw' : 'auto, ' + sizes) => `
  <div class="slides">
    <div class="track" tabindex="0" role="group" aria-label="Photos of the ${name}, scroll sideways">${photos.map(([file, alt], i) => photo(file, alt, fit, i > 0)).join('')}</div>
    <button class="arrow prev" type="button" aria-label="Previous photo of the ${name}">${ARROW.prev}</button>
    <button class="arrow next" type="button" aria-label="Next photo of the ${name}">${ARROW.next}</button>
    <button class="full" type="button"><span class="sr">Open full screen, ${name} photo</span> <span class="count">1 / ${photos.length}</span></button>
  </div>`;

function startSlides(box, photos, name) {
  const track = box.querySelector('.track');
  // The first photo loads as the card comes near. The others wait until the card is on the screen.
  new IntersectionObserver(([card], watcher) => {
    if (!card.isIntersecting) return;
    watcher.disconnect();
    track.querySelectorAll('[data-src]').forEach((img) => {
      img.srcset = img.dataset.srcset;
      img.src = img.dataset.src;
      img.removeAttribute('data-src');
    });
  }).observe(track);
  const at = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
  const go = (n) =>
    track.scrollTo({ left: ((n + photos.length) % photos.length) * track.clientWidth, behavior: calm() ? 'instant' : 'smooth' });
  box.querySelector('.prev').addEventListener('click', () => go(at() - 1));
  box.querySelector('.next').addEventListener('click', () => go(at() + 1));
  track.addEventListener(
    'scroll',
    () => {
      box.querySelector('.count').textContent = `${at() + 1} / ${photos.length}`;
    },
    { passive: true },
  );
  box.querySelector('.full').addEventListener('click', () =>
    openViewer(
      photos.map(([file, alt]) => [file, alt, name]),
      at(),
      box.querySelector('.slides'),
    ),
  );
}

/* ---------- Fullscreen viewer ---------- */

const viewer = $('viewer');
let shown = { list: [], i: 0 };

function showPhoto(i) {
  const { list } = shown;
  if (viewer.open) viewer.home = null; // moved on, so do not shrink back to the first photo
  shown.i = (i + list.length) % list.length;
  const [file, alt, text] = list[shown.i];
  $('viewer-img').src = `images/${file}-1200.webp`;
  $('viewer-img').alt = alt;
  $('viewer-text').textContent = text;
  $('viewer-count').textContent = `${shown.i + 1} of ${list.length}`;
}
// "from" is the small photo that was pressed. It grows to fill the screen.
function openViewer(list, i, from) {
  morph(
    from,
    () => {
      shown.list = list;
      showPhoto(i);
      viewer.showModal();
      viewer.home = from;
    },
    () => $('viewer-img'),
  );
}
viewer.querySelector('.prev').addEventListener('click', () => showPhoto(shown.i - 1));
viewer.querySelector('.next').addEventListener('click', () => showPhoto(shown.i + 1));
viewer.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') showPhoto(shown.i - 1);
  if (e.key === 'ArrowRight') showPhoto(shown.i + 1);
});
let touchX = 0;
viewer.addEventListener(
  'touchstart',
  (e) => {
    touchX = e.changedTouches[0].clientX;
  },
  { passive: true },
);
viewer.addEventListener('touchend', (e) => {
  const moved = e.changedTouches[0].clientX - touchX;
  if (Math.abs(moved) > 50) showPhoto(shown.i + (moved < 0 ? 1 : -1));
});

/* ---------- Gallery ---------- */

$('mosaic').innerHTML = GALLERY.map(
  ([file, alt, text], i) => `
  <li><button type="button" data-i="${i}" aria-label="Open photo: ${text}">${photo(file, alt, '(max-width: 700px) 45vw, 50vw')}<span>${text}</span></button></li>`,
).join('');
$('mosaic').addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) openViewer(GALLERY, Number(b.dataset.i), b);
});

/* ---------- Every popup closes with its X, its Done button or a click outside ---------- */

const outside = (d, e) => {
  const r = d.getBoundingClientRect();
  return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
};
document.querySelectorAll('dialog').forEach((d) => {
  let began = false; // the press must start outside too, so selecting text never closes the popup
  d.addEventListener('pointerdown', (e) => {
    began = outside(d, e);
  });
  d.addEventListener('click', (e) => {
    if ((began && outside(d, e)) || e.target.closest('[data-close]')) closeDialog(d);
  });
});
