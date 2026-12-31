/* Looks: swaps the colours, fonts and layout, and the order of the sections.
   The dates, guests and rooms are never touched, so nothing is lost when the look changes. */

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Each look leads with what that guest cares about most.
const ORDER = {
  classic: ['about', 'rooms', 'dining', 'places', 'gallery', 'benefits', 'reviews', 'questions', 'contact'],
  modern: ['about', 'rooms', 'benefits', 'dining', 'places', 'gallery', 'reviews', 'questions', 'contact'],
  beach: ['rooms', 'about', 'places', 'gallery', 'dining', 'benefits', 'reviews', 'questions', 'contact'],
  heritage: ['about', 'places', 'rooms', 'dining', 'gallery', 'benefits', 'reviews', 'questions', 'contact'],
  business: ['rooms', 'benefits', 'questions', 'contact', 'about', 'dining', 'places', 'gallery', 'reviews'],
};
const BAR = {
  // colour of the phone's top bar: day, night
  classic: ['#f6f3ec', '#14201c'],
  modern: ['#000000', '#000000'],
  beach: ['#ffffff', '#06222b'],
  heritage: ['#7d1d12', '#4a100a'],
  business: ['#ffffff', '#0f1115'],
};
const HERO_ALT = {
  classic: 'Kaup beach: palms, sand with dark boulders, and green sea',
  modern: 'Golden sun behind coconut palms, reflected in a calm bay at dusk',
  beach: 'Long blue pool with sun loungers under palms, leading towards the sea',
  heritage: 'Red garden path between flowering pots, leading to a long house with a tiled roof',
  business: 'Coconut palms reflected in a wide pool beside the sea in the early evening',
  stage: 'Two Yakshagana performers on stage in painted faces, crowns and red and gold costumes',
};
const main = $('main');
const dock = document.querySelectorAll('.dock [data-set]');

// Puts one look, in day or night colours, on the page.
function paint(look, mode) {
  if (look !== root.dataset.look || !root.dataset.ready) {
    root.dataset.look = look;
    ORDER[look].forEach((id) => main.append($(id)));
  }
  root.dataset.mode = mode;
  root.dataset.ready = 1;
  dock.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.set === look)));
  $('look-select').value = look;
  $('flip').textContent = mode === 'dark' ? 'Switch to day colours' : 'Switch to night colours';
  document.querySelector('meta[name=theme-color]').content = BAR[look][mode === 'dark' ? 1 : 0];
  showHero(); // written in index.html, so the first photo loads early
  $('hero-photo').alt = HERO_ALT[heroName(look, mode)];
}
const keep = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (e) {}
};

// Keep the guest on the section they were reading, even though its position moves.
function sectionInView() {
  const line = innerHeight * 0.4;
  return [...main.children].find((s) => {
    const r = s.getBoundingClientRect();
    return r.top <= line && r.bottom > line;
  });
}

// "from" is the button that was pressed. The new look spreads out from it. See motion.js.
function changeLook(look, from) {
  if (look === root.dataset.look) return;
  spread(from, () => {
    const here = scrollY > 80 && sectionInView();
    paint(look, root.dataset.mode);
    if (here) here.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  keep('ce-look', look);
  setHash(look);
}

function setHash(name) {
  try {
    history.replaceState(null, '', '#' + name);
  } catch (e) {}
}

dock.forEach((b) => b.addEventListener('click', () => changeLook(b.dataset.set, b)));
$('look-select').addEventListener('change', (e) => changeLook(e.target.value, e.target)); // phones get a list instead of five buttons
paint(root.dataset.look, root.dataset.mode);

/* Header: see-through over the hero photo, solid once the page moves */
const header = $('top');
const paintHeader = () => header.classList.toggle('solid', scrollY > 60);
addEventListener('scroll', paintHeader, { passive: true });
paintHeader();

/* Phone menu */
const menu = document.querySelector('.menu');
const setMenu = (open) => {
  menu.setAttribute('aria-expanded', String(open));
  menu.firstElementChild.textContent = open ? 'Close' : 'Menu';
  header.classList.toggle('open', open);
};
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
$('nav').addEventListener('click', (e) => {
  if (e.target.closest('a,button')) setMenu(false);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && header.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
