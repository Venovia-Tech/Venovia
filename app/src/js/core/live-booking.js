// Alat bersama untuk alur pemesanan mode live (meja, tiket, venue).
import { url } from './util.js';
import * as be from './backend.js';

export { be };

// Harus masuk dulu; kembali ke halaman ini setelah login.
export async function ensureLogin() {
  const user = await be.getUser();
  if (user) return user;
  const here = location.pathname.split('/').slice(-2).join('/') + location.search;
  location.assign(url('masuk/?next=' + encodeURIComponent(here)));
  return new Promise(() => {});
}

// Nomor WA Indonesia → format yang diterima database (+62…)
export const normPhone = (s) => {
  const d = String(s || '').replace(/[\s-]/g, '');
  return d.startsWith('0') ? '+62' + d.slice(1) : d.startsWith('62') ? '+' + d : d;
};

// Kunci idempoten per pilihan: klik ganda / muat ulang tidak membuat pesanan ganda.
export function idemKey(scope) {
  const k = 'venovia.idem.' + scope;
  let v = sessionStorage.getItem(k);
  if (!v) { v = crypto.randomUUID(); sessionStorage.setItem(k, v); }
  return v;
}
export const clearIdem = (scope) => sessionStorage.removeItem('venovia.idem.' + scope);

export const orderUrl = (id) => url('saya/pesanan.html?id=' + encodeURIComponent(id));

// Pesan ramah untuk kode galat pemesanan
const MSG = {
  SESSION_NOT_AVAILABLE: 'Malam itu belum dibuka untuk reservasi. Pilih tanggal lain.',
  EVENT_NOT_ON_SALE: 'Penjualan tiket acara ini belum dibuka atau sudah ditutup.',
  MAX_PER_ORDER: 'Jumlah tiket melebihi batas per pesanan.',
  SEAT_NOT_FOUND: 'Kursi tidak ditemukan. Muat ulang halaman.',
  CATEGORY_NOT_FOUND: 'Kategori tiket tidak ditemukan. Muat ulang halaman.',
  BELOW_MIN_HOURS: 'Durasi sewa di bawah minimum venue.',
  OVER_CAPACITY: 'Jumlah tamu melebihi kapasitas venue.',
  PERIOD_INVALID: 'Jam selesai harus setelah jam mulai.',
  PACKAGE_NOT_FOUND: 'Paket tidak ditemukan. Muat ulang halaman.',
  ITEMS_EMPTY: 'Pilih minimal satu tiket.',
};
export function bookingError(err) {
  const m = String(err?.message || '');
  for (const [k, v] of Object.entries(MSG)) if (m.includes(k)) return v + (err.hint && !/^Maks|^Minimal|^Kapasitas/.test(err.hint) ? '' : err.hint ? ` (${err.hint})` : '');
  return err?.friendly || be.friendlyError(err);
}
