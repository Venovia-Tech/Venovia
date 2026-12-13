// Koneksi ke Supabase (hanya aktif bila CONFIG.live). Pustaka dimuat malas agar halaman demo tetap ringan.
// Tidak ada kunci rahasia di sini: publishable key + RLS di database yang menjaga data.
import { CONFIG } from '../config.js';

let clientPromise = null;

export function getClient() {
  if (!CONFIG.live) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      }));
  }
  return clientPromise;
}

// Pesan galat yang ramah (kode dari fungsi database / Supabase Auth)
const MESSAGES = {
  AUTH_REQUIRED: 'Silakan masuk terlebih dahulu.',
  TABLE_UNAVAILABLE: 'Meja ini baru saja dipesan orang lain. Pilih meja lain.',
  SEAT_UNAVAILABLE: 'Kursi ini baru saja diambil orang lain. Pilih kursi lain.',
  SPACE_UNAVAILABLE: 'Jadwal ini sudah terisi. Pilih tanggal atau jam lain.',
  SOLD_OUT: 'Tiket kategori ini habis atau sisanya tidak cukup.',
  TOO_MANY_ACTIVE_HOLDS: 'Kamu masih punya 3 pesanan yang menunggu pembayaran. Selesaikan atau batalkan dulu.',
  GUEST_COUNT_INVALID: 'Jumlah tamu melebihi kapasitas meja.',
  FORBIDDEN: 'Kamu tidak punya akses untuk tindakan ini.',
  NOT_FOUND: 'Data tidak ditemukan.',
  'Invalid login credentials': 'Email atau kata sandi salah.',
  'Email not confirmed': 'Email belum diverifikasi. Cek kotak masuk (atau folder spam) untuk tautan verifikasi.',
  'User already registered': 'Email ini sudah terdaftar. Silakan masuk atau gunakan "Lupa kata sandi".',
  'Password should be at least 6 characters': 'Kata sandi minimal 8 karakter.',
  'For security purposes, you can only request this after': 'Terlalu sering. Tunggu sebentar lalu coba lagi.',
  'Email rate limit exceeded': 'Terlalu banyak email terkirim. Coba lagi beberapa menit lagi.',
  'New password should be different from the old password.': 'Kata sandi baru harus berbeda dari yang lama.',
};
export function friendlyError(err) {
  const msg = String(err?.message || err || '');
  for (const [k, v] of Object.entries(MESSAGES)) if (msg.includes(k)) return v;
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  return 'Terjadi kesalahan. Coba lagi sebentar lagi.';
}

export async function rpc(fn, args = {}) {
  const sb = await getClient();
  if (!sb) throw new Error('Backend belum dikonfigurasi');
  const { data, error } = await sb.rpc(fn, args);
  if (error) { const e = new Error(error.message); e.code = error.code; e.hint = error.hint; e.friendly = friendlyError(error); throw e; }
  return data;
}

// ---------- Auth ----------
export async function getSession() {
  const sb = await getClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session || null;
}
export async function getUser() { return (await getSession())?.user || null; }

export async function onAuthChange(cb) {
  const sb = await getClient();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data.subscription.unsubscribe();
}

const siteUrl = (path) => new URL(document.querySelector('meta[name="site-root"]')?.content + path, location.href).href;

export async function signUp({ email, password, fullName }) {
  const sb = await getClient();
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { full_name: fullName }, emailRedirectTo: siteUrl('masuk/?mode=verified') },
  });
  if (error) throw error;
  return data;
}
export async function signIn({ email, password }) {
  const sb = await getClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}
export async function signOut() {
  const sb = await getClient();
  await sb?.auth.signOut();
}
export async function requestPasswordReset(email) {
  const sb = await getClient();
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: siteUrl('masuk/?mode=reset') });
  if (error) throw error;
}
export async function updatePassword(password) {
  const sb = await getClient();
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
}
export async function resendVerification(email) {
  const sb = await getClient();
  const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: siteUrl('masuk/?mode=verified') } });
  if (error) throw error;
}

// Halaman terlindungi: arahkan ke halaman masuk bila belum login
export async function requireUser() {
  const user = await getUser();
  if (!user) {
    const here = location.pathname.split('/').slice(-2).join('/');
    location.replace(siteUrl('masuk/?next=' + encodeURIComponent(here + location.search)));
    return new Promise(() => {}); // berhenti di sini
  }
  return user;
}

// ---------- Profil ----------
export async function getProfile() {
  const sb = await getClient();
  const user = await getUser();
  if (!user) return null;
  const { data, error } = await sb.from('profiles').select('full_name, phone, city_id, marketing_opt_in').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return { ...data, email: user.email };
}
export async function updateProfile(patch) {
  const sb = await getClient();
  const user = await getUser();
  const { error } = await sb.from('profiles').update(patch).eq('id', user.id);
  if (error) throw error;
}

// ---------- Data akun ----------
export async function myNotifications(limit = 30) {
  const sb = await getClient();
  const { data, error } = await sb.from('notifications').select('id, type, title, body, link, read_at, created_at').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data;
}
export async function myTickets() {
  const sb = await getClient();
  const { data, error } = await sb.from('tickets').select('id, kind, label, holder_name, status, issued_at, used_at, booking_id').order('issued_at', { ascending: false }).limit(100);
  if (error) throw error;
  return data;
}
export async function myRefunds() {
  const sb = await getClient();
  const { data, error } = await sb.from('refunds').select('id, booking_id, amount, status, reason, created_at').order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}
export async function mySupport() {
  const sb = await getClient();
  const { data, error } = await sb.from('support_requests').select('id, category, subject, status, created_at, booking_id').order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}
export async function createSupport({ category, subject, body, bookingId }) {
  const sb = await getClient();
  const user = await getUser();
  const { data, error } = await sb.from('support_requests').insert({ user_id: user.id, category, subject, booking_id: bookingId || null }).select('id').single();
  if (error) throw error;
  const { error: e2 } = await sb.from('support_messages').insert({ request_id: data.id, author_id: user.id, body });
  if (e2) throw e2;
  return data.id;
}
