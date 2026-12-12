import '../../styles/main.css';
import { $, $$, esc, store } from './util.js';
import { ICON } from './icons.js';
import { enhanceAllDates } from '../components/datepicker.js';

// ---------- Header, navigasi mobile, tab bar ----------
function initHeader() {
  const header = $('.site-header');
  if (!header) return;
  const page = document.body.dataset.page || '';
  $$('[data-nav]').forEach((a) => { if (a.dataset.nav === page) a.setAttribute('aria-current', 'page'); });

  if (document.body.dataset.heroHeader !== undefined || page === 'home') header.classList.add('transparent');
  if (header.classList.contains('transparent')) {
    const onScroll = () => header.classList.toggle('transparent', window.scrollY < 40);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
  }

  const nav = $('.mobile-nav');
  const btn = $('.menu-btn');
  if (nav && btn) {
    const open = (v) => {
      nav.classList.toggle('open', v);
      btn.setAttribute('aria-expanded', String(v));
      nav.setAttribute('aria-hidden', String(!v));
      document.body.style.overflow = v ? 'hidden' : '';
      if (v) $('.close', nav)?.focus();
    };
    btn.addEventListener('click', () => open(true));
    nav.addEventListener('click', (e) => { if (e.target === nav || e.target.closest('.close') || e.target.closest('a')) open(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { open(false); btn.focus(); } });
  }
  $$('.tabbar [data-icon]').forEach((a) => a.insertAdjacentHTML('afterbegin', ICON[a.dataset.icon] || ''));
}

// ---------- Animasi masuk (halus, menghormati reduce-motion) ----------
function initReveal() {
  const els = $$('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}
export const observeReveal = (root = document) => {
  const els = $$('.reveal:not(.in)', root);
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }));
  els.forEach((e) => io.observe(e));
};

// ---------- Toast ----------
let toastEl, toastT;
export function toast(msg) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// ---------- Modal ----------
export function modal(html, { onClose } = {}) {
  const m = document.createElement('div');
  m.className = 'modal open';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.innerHTML = `<div class="sheet" tabindex="-1">${html}</div>`;
  const prev = document.activeElement;
  const close = () => { m.remove(); document.body.style.overflow = ''; prev?.focus?.(); onClose?.(); };
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.append(m);
  document.body.style.overflow = 'hidden';
  $('.sheet', m).focus();
  return { el: m, close };
}

// ---------- Lightbox galeri ----------
export function lightbox(images, start = 0) {
  let i = start;
  const lb = document.createElement('div');
  lb.className = 'lightbox open';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-label', 'Galeri foto');
  lb.innerHTML = `<div><img alt=""><p class="cap"></p></div>
    <button class="icon-btn lb-close" aria-label="Tutup">${ICON.close}</button>
    <button class="icon-btn lb-prev" aria-label="Sebelumnya">${ICON.left}</button>
    <button class="icon-btn lb-next" aria-label="Berikutnya">${ICON.right}</button>`;
  const show = () => { $('img', lb).src = images[i].src; $('img', lb).alt = images[i].alt; $('.cap', lb).textContent = `${i + 1} / ${images.length} · ${images[i].alt}`; };
  const close = () => { lb.remove(); document.body.style.overflow = ''; removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { i = (i + 1) % images.length; show(); } if (e.key === 'ArrowLeft') { i = (i - 1 + images.length) % images.length; show(); } };
  lb.addEventListener('click', (e) => {
    if (e.target === lb || e.target.closest('.lb-close')) close();
    if (e.target.closest('.lb-next')) { i = (i + 1) % images.length; show(); }
    if (e.target.closest('.lb-prev')) { i = (i - 1 + images.length) % images.length; show(); }
  });
  addEventListener('keydown', key);
  document.body.append(lb);
  document.body.style.overflow = 'hidden';
  show();
  $('.lb-close', lb).focus();
}

// ---------- Favorit (demo, tersimpan di perangkat) ----------
export function bindFavs(root = document) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.fav');
    if (!b) return;
    e.preventDefault();
    const on = store.toggleFav(b.dataset.id);
    b.setAttribute('aria-pressed', String(on));
    toast(on ? 'Disimpan ke favorit (di perangkat ini)' : 'Dihapus dari favorit');
  });
}

// ---------- Validasi formulir sederhana ----------
export function validate(form) {
  let ok = true;
  $$('[data-req]', form).forEach((inp) => {
    const v = (inp.type === 'checkbox' ? (inp.checked ? 'x' : '') : inp.value).trim();
    let msg = '';
    if (!v) msg = inp.dataset.req || 'Wajib diisi';
    else if (inp.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'Format email belum benar';
    else if (inp.dataset.phone !== undefined && !/^(\+?62|0)8\d{7,12}$/.test(v.replace(/[\s-]/g, ''))) msg = 'Gunakan nomor WhatsApp Indonesia, mis. 0812…';
    else if (inp.type === 'number' && inp.min && +v < +inp.min) msg = `Minimal ${inp.min}`;
    else if (inp.type === 'number' && inp.max && +v > +inp.max) msg = `Maksimal ${inp.max}`;
    inp.setAttribute('aria-invalid', msg ? 'true' : 'false');
    const err = inp.closest('.field, .check')?.querySelector('.err');
    if (err) err.textContent = msg;
    if (msg && ok) { (inp.dataset.dp ? inp.previousElementSibling : inp).focus(); ok = false; }
  });
  return ok;
}

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

export const demoNote = (what) => `<div class="notice"><b>Mode demo.</b> ${esc(what)} belum terhubung ke sistem venue atau pembayaran, jadi belum ada yang terkirim atau ditagihkan. Data hanya tersimpan di perangkat ini (lihat <a class="link" href="${document.querySelector('meta[name="site-root"]').content}saya/">Aktivitas saya</a>).</div>`;

// ---------- Init global ----------
initHeader();
initReveal();
enhanceAllDates();
bindFavs();
