// Sistem gerak VENOVIA: muncul saat gulir, parallax, gulir halus, dan transisi antarhalaman.
// Pembagian tugas (supaya pustaka tidak tumpang tindih):
//   CSS         → hover, hero, mikro-interaksi, transisi halaman (View Transitions bawaan browser)
//   Lenis       → gulir halus, hanya perangkat dengan mouse/trackpad
//   GSAP        → adegan gulir di beranda saja (lihat pages/home-scenes.js), dimuat belakangan
//   three.js    → POV 3D saja
import { $$ } from './util.js';

export const MOTION_OK = 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// Elemen yang otomatis diberi animasi muncul (selain yang sudah berkelas .reveal).
const AUTO_REVEAL = '.section-head, .fv-head, .fv-item, .ed-main, .ed-item, .how-step, .how-foot, .pt-media, .pt-copy, .ea > *, .avail, .peek-copy > *, .peek-view';
let revealIO;

function tagReveal(root) {
  $$(AUTO_REVEAL, root).forEach((el) => el.classList.add('reveal'));
  // Stagger: saudara dalam satu grid muncul bergantian (maks 6 langkah).
  $$('.reveal:not(.in)', root).forEach((el) => {
    if (el.style.getPropertyValue('--d')) return;
    const sibs = [...(el.parentElement?.children || [])].filter((c) => c.classList.contains('reveal'));
    el.style.setProperty('--d', `${Math.min(Math.max(sibs.indexOf(el), 0), 6) * 80}ms`);
  });
}

export function reveal(root = document) {
  if (!revealIO) { $$('.reveal, [data-words]', root).forEach((e) => e.classList.add('in')); return; }
  tagReveal(root);
  $$('.reveal:not(.in), [data-words]:not(.in)', root).forEach((e) => revealIO.observe(e));
}

// Judul besar: tiap kata menyala bergantian. Teks dipecah SETELAH terjemahan selesai,
// sehingga kamus tetap mengenali kalimat utuhnya; pembaca layar membaca aria-label.
function splitWords() {
  $$('[data-words]').forEach((el) => {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    el.setAttribute('data-no-i18n', '');
    el.innerHTML = `<span class="sr-only"></span><span aria-hidden="true"></span>`;
    el.firstChild.textContent = text;
    text.split(' ').forEach((w, i) => {
      const s = document.createElement('span');
      s.className = 'w'; s.style.setProperty('--i', i); s.textContent = w;
      el.lastChild.append(s, ' ');
    });
  });
}

function initParallax() {
  const items = $$('[data-parallax]');
  if (!items.length || !matchMedia('(min-width: 961px)').matches) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    const vh = innerHeight;
    items.forEach((el) => {
      const r = el.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const k = Number(el.dataset.parallax) || 0.1;
      el.style.setProperty('--py', `${((r.top + r.height / 2 - vh / 2) * -k).toFixed(1)}px`);
    });
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

// Gulir halus. Jendela modal, kalender, daftar, dan kanvas 3D tetap memakai gulir bawaan.
export let lenisReady = Promise.resolve(null);
function initLenis() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  lenisReady = import('lenis').then(({ default: Lenis }) => new Lenis({
    autoRaf: true, lerp: 0.12, anchors: true,
    prevent: (n) => document.body.style.overflow === 'hidden' || Boolean(n.closest?.('.pov-viewport, .dp-pop, .modal, .lightbox, .dtable-wrap, textarea, select')),
  })).catch(() => null);
}

// Foto kartu "tumbuh" menjadi foto utama halaman detail (bila browser mendukung).
function initSharedMedia() {
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a.card, a.fv-item, a.ed-main, a.thumb');
    if (!a || e.defaultPrevented || e.target.closest('.fav')) return;
    const im = a.querySelector('img');
    if (!im) return;
    $$('[data-vt]').forEach((x) => { x.style.viewTransitionName = 'none'; });
    im.style.viewTransitionName = 'vt-media';
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) $$('img, [data-vt]').forEach((x) => { x.style.viewTransitionName = ''; });
  });
}

export function initMotion(i18nReady) {
  initSharedMedia();
  if (!MOTION_OK) { $$('.reveal, [data-words]').forEach((e) => e.classList.add('in')); return; }
  document.documentElement.classList.add('motion');
  revealIO = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
  Promise.resolve(i18nReady).then(splitWords);
  reveal(document);
  initParallax();
  initLenis();
}
