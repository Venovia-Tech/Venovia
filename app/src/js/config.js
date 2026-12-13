// Konfigurasi situs. TIDAK ada kunci rahasia di sini (semua yang ada di frontend bisa dilihat publik).
const env = import.meta.env || {};

export const CONFIG = {
  // Contoh: '6281234567890' (format internasional tanpa +). Kosong = tombol WhatsApp disembunyikan.
  whatsapp: '',
  // Contoh: 'partner@venovia.id'. Kosong = tombol email disembunyikan.
  email: '',
  // URL API backend lama (tidak dipakai lagi; backend = Supabase di bawah).
  apiBase: '',
  // Formulir daftar tunggu eksternal (mis. Google Form). Jika diisi, tombol "Daftar akses awal" membuka link ini.
  waitlistUrl: '',
  // Supabase: URL project + publishable key (aman untuk publik; data dilindungi RLS di database).
  // Diisi lewat file app/.env.<mode> saat build (mis. `npm run build:staging`). Kosong = mode demo lokal.
  supabaseUrl: env.VITE_SUPABASE_URL || '',
  supabaseKey: env.VITE_SUPABASE_PUBLISHABLE_KEY || '',
  envLabel: env.VITE_ENV_LABEL || '',
  // Pembayaran: 'xendit' (sandbox/production ditentukan oleh kunci RAHASIA di server, bukan di sini) atau kosong.
  paymentsProvider: env.VITE_PAYMENTS_PROVIDER || '',
};
// live = tersambung ke database. Data tetap contoh (berlabel demo) sampai ada listing mitra sungguhan.
CONFIG.live = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseKey);
CONFIG.demo = !CONFIG.live;
CONFIG.paymentsEnabled = CONFIG.live && Boolean(CONFIG.paymentsProvider);
CONFIG.paymentsLabel = CONFIG.paymentsProvider === 'xendit' ? 'Xendit' : CONFIG.paymentsProvider;
