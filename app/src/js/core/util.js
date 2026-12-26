// Utilitas kecil bersama.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const ROOT = document.querySelector('meta[name="site-root"]')?.content || './';
// Gambar: nama aset bawaan (img/<nama>.webp) atau URL penuh (foto unggahan mitra di Supabase Storage)
export const img = (name, size = '') => (/^https?:\/\//.test(name || '') ? name : `${ROOT}img/${name}${size ? '-' + size : ''}.webp`);
export const url = (path) => ROOT + path;

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// ---------- Bahasa ----------
// Bahasa Indonesia = utama. Inggris dipilih lewat tombol ID/EN (disimpan di perangkat) atau ?lang=en.
// Halaman internal (dasbor mitra, pemindai, admin) selalu berbahasa Indonesia.
const INTERNAL = ['admin', 'operasi', 'pass', 'mitra-dashboard', 'scan'];
export const LANG_KEY = 'venovia.lang';
export const LANG = (() => {
  if (INTERNAL.includes(document.body?.dataset.page)) return 'id';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'id') localStorage.setItem(LANG_KEY, q);
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'id';
  } catch { return 'id'; }
})();
export const EN = LANG === 'en';
export const LOCALE = EN ? 'en-GB' : 'id-ID';
export const tr = (id, en) => (EN ? en : id);

export const rupiah = (n) => 'Rp' + Math.round(n).toLocaleString(EN ? 'en-US' : 'id-ID');
export const rupiahShort = (n) => {
  const f = (x) => x.toLocaleString(EN ? 'en-US' : 'id-ID', { maximumFractionDigits: 1 });
  if (n >= 1e9) return 'Rp' + f(n / 1e9) + (EN ? 'B' : ' M');
  if (n >= 1e6) return 'Rp' + f(n / 1e6) + (EN ? 'M' : ' jt');
  if (n >= 1e3) return 'Rp' + Math.round(n / 1e3) + (EN ? 'K' : ' rb');
  return rupiah(n);
};
export const num = (n) => Number(n).toLocaleString(EN ? 'en-US' : 'id-ID');

const DAYS = EN ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = EN ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// Nama hari (mulai Senin) & bulan penuh, untuk kalender.
export const WEEK_MON = EN ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
export const MONTHS_FULL = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] : ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const fmtDate = (iso, withDay = true) => {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return `${withDay ? DAYS[d.getDay()] + ', ' : ''}${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const dateParts = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return { d: d.getDate(), m: MONTHS[d.getMonth()].toUpperCase(), wd: DAYS[d.getDay()] };
};
export const todayISO = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const params = () => Object.fromEntries(new URLSearchParams(location.search));
export const setParams = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => v !== '' && v != null && p.set(k, v));
  const q = p.toString();
  try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '')); } catch { /* bingkai sandbox */ }
};

export const refCode = (prefix) => `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

// sessionStorage aman (bisa diblokir di browser tertentu)
export const session = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { sessionStorage.removeItem(k); } catch { /* abaikan */ } },
};

// Penyimpanan lokal (mode demo). Semua aktivitas tersimpan di perangkat ini saja.
const KEY = 'venovia.v2';
export const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || { activity: [], favs: [] }; } catch { return { activity: [], favs: [] }; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage penuh/diblokir */ } },
  addActivity(a) { const s = this.get(); s.activity.unshift({ ...a, at: new Date().toISOString() }); s.activity = s.activity.slice(0, 50); this.set(s); },
  toggleFav(id) { const s = this.get(); const i = s.favs.indexOf(id); i >= 0 ? s.favs.splice(i, 1) : s.favs.push(id); this.set(s); return i < 0; },
  isFav(id) { return this.get().favs.includes(id); },
};
