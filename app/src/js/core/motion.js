// Sistem gerak VENOVIA: muncul saat gulir, gulir halus, dan transisi antarhalaman.
// Pembagian tugas (supaya pustaka tidak tumpang tindih):
//   CSS         → hover, hero, mikro-interaksi, transisi halaman (View Transitions bawaan browser)
//   Lenis       → gulir halus, hanya perangkat dengan mouse/trackpad
//   three.js    → POV 3D saja
import { $$ } from './util.js';

export const MOTION_OK = 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// Elemen yang otomatis diberi animasi muncul (selain yang sudah berkelas .reveal).
const AUTO_REVEAL = '.section-head, .hd, .strip, .fv-item, .ed-main, .ed-item, .how-step, .how-foot, .pt-media, .pt-copy, .ea > *, .avail';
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
  if (!revealIO) { $$('.reveal', root).forEach((e) => e.classList.add('in')); return; }
  tagReveal(root);
  $$('.reveal:not(.in)', root).forEach((e) => revealIO.observe(e));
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
    const a = e.target.closest?.('a.card, a.fv-item, a.ed-main');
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

export function initMotion() {
  initSharedMedia();
  if (!MOTION_OK) { $$('.reveal').forEach((e) => e.classList.add('in')); return; }
  document.documentElement.classList.add('motion');
  revealIO = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
  reveal(document);
  initLenis();
}
