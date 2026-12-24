import '../../styles/main.css';
import '../../styles/cinema.css';
import { $, $$, esc, store, EN } from './util.js';
import { ICON } from './icons.js';
import { enhanceAllDates } from '../components/datepicker.js';
import { CONFIG } from '../config.js';
import { initI18n, setLang } from './i18n.js';
import { initMotion, reveal } from './motion.js';

// Tombol merah di header mengikuti isi halaman (label merek, sama di ID & EN).
const HEADER_CTA = {
  venue: ['Find a Venue', '#cari'], meja: ['Reserve a Table', '#cari'], acara: ['Get Tickets', '#cari'],
  'venue-detail': ['Book Now', '#ajukan'], 'meja-detail': ['Reserve a Table', '#plan-title'], 'acara-detail': ['Get Tickets', '#tiket'],
  mitra: ['Become a Partner', '#daftar'],
};

// ---------- Header, navigasi mobile, tab bar ----------
function initHeader() {
  const header = $('.site-header');
  if (!header) return;
  const page = document.body.dataset.page || '';
  $$('[data-nav]').forEach((a) => { if (a.dataset.nav === page) a.setAttribute('aria-current', 'page'); });

  const cta = HEADER_CTA[document.body.dataset.cta || page];
  if (cta) { const a = $('a[data-cta]'); $('[data-cta-text]', a).textContent = cta[0]; a.setAttribute('href', cta[1]); }
  $('[data-cta-text]')?.setAttribute('data-no-i18n', '');
  initDiscover(header);

  if (document.body.dataset.heroHeader !== undefined) header.classList.add('transparent');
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
      nav.inert = !v;
      document.body.style.overflow = v ? 'hidden' : '';
      if (v) $('.close', nav)?.focus();
    };
    btn.addEventListener('click', () => open(true));
    nav.addEventListener('click', (e) => { if (e.target === nav || e.target.closest('.close') || e.target.closest('a')) open(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { open(false); btn.focus(); } });
  }
  $$('.tabbar [data-icon]').forEach((a) => a.insertAdjacentHTML('afterbegin', ICON[a.dataset.icon] || ''));
  const soc = $('[data-socials]');
  if (soc) {
    const S = CONFIG.socials || {};
    soc.innerHTML = Object.entries(S).filter(([, u]) => u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="VENOVIA di ${esc(k)}">${ICON[k] || ICON.chat}</a>`).join('');
    if (!soc.innerHTML) soc.remove();
  }
  if (CONFIG.live) initLiveHeader();
}

// Panel Discover: klik/Enter untuk membuka, Esc atau klik di luar untuk menutup.
function initDiscover(header) {
  const btn = $('[data-disc]', header), panel = $('.disc', header);
  if (!btn || !panel) return;
  let openY = 0;
  const open = (v) => {
    openY = scrollY;
    btn.setAttribute('aria-expanded', String(v));
    panel.classList.toggle('open', v);
    header.classList.toggle('menu-open', v);
  };
  btn.addEventListener('click', () => open(btn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', (e) => { if (!header.contains(e.target)) open(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel.classList.contains('open')) { open(false); btn.focus(); } });
  panel.addEventListener('focusout', (e) => { if (e.relatedTarget && !panel.contains(e.relatedTarget) && e.relatedTarget !== btn) open(false); });
  addEventListener('scroll', () => { if (panel.classList.contains('open') && Math.abs(scrollY - openY) > 60) open(false); }, { passive: true }); // sentuhan gulir kecil tidak menutup panel
}

// Mode live: label lingkungan + tombol akun sesuai status login
async function initLiveHeader() {
  const bar = $('.demo-bar');
  if (bar) bar.innerHTML = `<b>${esc(CONFIG.envLabel || 'Pratinjau')}.</b> Terhubung ke database uji; semua tempat &amp; harga masih contoh dan <b>pembayaran belum aktif</b>.`;
  const { getUser, onAuthChange } = await import('./backend.js');
  $$('a[href$="masuk/"]').forEach((a) => { a.dataset.authLink = ''; a.dataset.origText = a.textContent; });
  const paint = (user) => {
    $$('a[data-auth-link]').forEach((a) => {
      a.textContent = user ? 'Akun saya' : a.dataset.origText;
      a.href = a.href.replace(/(masuk|saya)\/$/, user ? 'saya/' : 'masuk/');
    });
    $$('[data-signup]').forEach((a) => { a.hidden = Boolean(user); });
  };
  paint(await getUser());
  onAuthChange((_ev, session) => paint(session?.user || null));
}

// ---------- Gerak ----------
export const observeReveal = (root = document) => {
  if (CONFIG.live) syncFavs(root);
  reveal(root);
};

// Tombol yang sedang memproses: putaran di dalam tombol, tidak bisa ditekan dua kali.
export function busy(btn, on = true) {
  btn.disabled = on;
  if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
}

// ---------- Tombol bahasa ID / EN ----------
function initLangToggle() {
  const internal = ['admin', 'mitra-dashboard', 'scan'].includes(document.body.dataset.page);
  $$('[data-lang-toggle]').forEach((b) => {
    if (internal) { (b.closest('.m-lang') || b).hidden = true; return; }
    const full = b.textContent.length > 2;
    b.textContent = EN ? (full ? 'Bahasa Indonesia' : 'ID') : (full ? 'English' : 'EN');
    b.lang = EN ? 'id' : 'en';
    b.setAttribute('aria-label', EN ? 'Ganti ke Bahasa Indonesia' : 'Switch to English');
    b.setAttribute('data-no-i18n', '');
    b.addEventListener('click', () => setLang(EN ? 'id' : 'en'));
  });
}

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

// ---------- Favorit ----------
// Demo: tersimpan di perangkat. Live: tersimpan di akun (butuh login).
let favSet = null;
async function loadFavs() {
  if (!CONFIG.live) return null;
  if (favSet) return favSet;
  const { getUser, rpc } = await import('./backend.js');
  if (!(await getUser())) return (favSet = new Set());
  try { favSet = new Set((await rpc('my_favorites')).map((f) => `${f.target_type}:${f.slug}`)); } catch { favSet = new Set(); }
  return favSet;
}
export async function syncFavs(root = document) {
  const set = await loadFavs();
  if (!set) return;
  $$('.fav', root).forEach((b) => b.setAttribute('aria-pressed', String(set.has(`${b.dataset.kind}:${b.dataset.id}`))));
}
export function bindFavs(root = document) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('.fav');
    if (!b) return;
    e.preventDefault();
    if (!CONFIG.live) {
      const on = store.toggleFav(b.dataset.id);
      b.setAttribute('aria-pressed', String(on));
      toast(on ? 'Disimpan ke favorit (di perangkat ini)' : 'Dihapus dari favorit');
      return;
    }
    const { getUser, rpc } = await import('./backend.js');
    if (!(await getUser())) { toast('Masuk dulu untuk menyimpan favorit'); return; }
    try {
      const on = await rpc('toggle_favorite', { p_type: b.dataset.kind, p_slug: b.dataset.id });
      const set = await loadFavs();
      set[on ? 'add' : 'delete'](`${b.dataset.kind}:${b.dataset.id}`);
      b.setAttribute('aria-pressed', String(on));
      toast(on ? 'Disimpan ke favorit akunmu' : 'Dihapus dari favorit');
    } catch (err) { toast(err.friendly || 'Gagal menyimpan favorit'); }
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
const i18nReady = initI18n();
initLangToggle();
initHeader();
initMotion(i18nReady);
enhanceAllDates();
bindFavs();
