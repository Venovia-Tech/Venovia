// Hero sinematik: latar berganti dengan crossfade, dikendalikan gambar kecil, panah, atau waktu.
// Berhenti saat kursor/fokus ada di kendali, saat tab tidak aktif, dan bila "kurangi gerakan" menyala.
import { $, $$, esc, ROOT, img } from '../core/util.js';
import { MOTION_OK } from '../core/motion.js';

const DWELL = 7000;

// Foto hero resolusi tinggi (img/hero/<nama>-{2400,1280,m}.webp) atau foto listing biasa.
export function heroPicture(name, { eager = false, listing = false } = {}) {
  const attrs = `alt="" decoding="async" width="2400" height="1500" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}`;
  if (listing) return `<img src="${img(name)}" ${attrs}>`;
  const b = `${ROOT}img/hero/${name}`;
  return `<picture><source media="(max-width: 640px) and (orientation: portrait)" srcset="${b}-m.webp"><img src="${b}-1280.webp" srcset="${b}-1280.webp 1280w, ${b}-2400.webp 2400w" sizes="100vw" ${attrs}></picture>`;
}

// slides: [{ hero | listing, label }]. Slide pertama sudah ada di HTML (cepat tampil).
export function mountHero(root, slides, { onChange } = {}) {
  const bg = $('.cine-bg', root);
  slides.slice(bg.children.length).forEach((s) => {
    const d = document.createElement('div');
    d.className = 'cine-slide';
    d.dataset.lazy = JSON.stringify(s);
    bg.append(d);
  });
  const els = [...bg.children];
  const bars = $('.bars', root);
  if (bars) bars.innerHTML = slides.map(() => '<i></i>').join('');
  root.style.setProperty('--dwell', `${DWELL}ms`);
  let cur = 0, timer;

  const fill = (i) => {
    const el = els[i];
    if (!el?.dataset.lazy) return Promise.resolve();
    const s = JSON.parse(el.dataset.lazy);
    delete el.dataset.lazy;
    el.innerHTML = heroPicture(s.hero || s.listing, { listing: !s.hero, eager: true });
    return $('img', el).decode().catch(() => {});
  };
  const paint = () => {
    if (bars) [...bars.children].forEach((b, i) => { b.className = i < cur ? 'done' : i === cur ? 'on' : ''; });
    $$('[data-slide]', root).forEach((b) => b.setAttribute('aria-current', String(+b.dataset.slide === cur)));
    const n = $('[data-n]', root);
    if (n) n.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    onChange?.(cur);
  };
  const plan = () => {
    clearTimeout(timer);
    if (MOTION_OK && !document.hidden && !root.classList.contains('paused')) timer = setTimeout(() => go(cur + 1), DWELL);
  };
  let want = 0;
  async function go(i) {
    i = (i + slides.length) % slides.length;
    want = i;
    if (i === cur) return;
    await fill(i); // foto sudah siap sebelum crossfade dimulai: tidak ada kedipan
    if (want !== i || i === cur) return;
    els.forEach((el, k) => { el.classList.toggle('prev', k === cur); el.classList.toggle('on', k === i); });
    cur = i;
    paint(); plan();
    fill((i + 1) % slides.length);
  }
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button[data-slide]');
    if (t) go(+t.dataset.slide);
    const s = e.target.closest('[data-step-slide]');
    if (s) go(cur + Number(s.dataset.stepSlide));
  });
  const pause = (v) => () => { root.classList.toggle('paused', v); if (v) clearTimeout(timer); else { paint(); plan(); } };
  $$('.thumbs, .cine-nav, .find', root).forEach((z) => {
    z.addEventListener('mouseenter', pause(true)); z.addEventListener('mouseleave', pause(false));
    z.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) pause(true)(); });
    z.addEventListener('focusout', pause(false));
  });
  document.addEventListener('visibilitychange', plan);
  paint(); plan();
  (window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(() => fill(1));
  return { go };
}

export const thumbButton = (i, src, label, sub = '') =>
  `<button class="thumb" type="button" data-slide="${i}" aria-label="${esc(label)}"><img src="${src}" alt="" width="400" height="250" decoding="async"><span class="cap">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
