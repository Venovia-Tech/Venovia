# Integrasi backend

> **Update 12 Des 2026 (branch `development`)** — Milestone 1 sudah dibangun: skema database lengkap,
> mesin booking anti-dobel, RLS, pembayaran (struktur Xendit), komisi, QR aman, check-in.
> Kode & cara uji: [`supabase/README.md`](../supabase/README.md). Belum diterapkan ke Supabase dan situs belum tersambung.
> Tabel di bawah = rencana awal; kolom "Status" menunjukkan posisi sekarang.
>
> **Update 13 Des 2026 — Milestone 2:** situs punya dua mode. Build biasa (`npm run build`, yang dipakai situs live)
> tetap **mode demo** (tanpa env Supabase). Build `npm run build:staging` memakai `app/.env.staging` → **mode live**
> ke proyek `venovia-staging`: pencarian Venue/Meja/Acara dari database, masuk/daftar/verifikasi/lupa sandi,
> halaman Akun saya (pesanan, tiket, notifikasi, favorit, refund, bantuan, profil & kata sandi).
> Uji: `npm run test:live` (UI mode live dengan Supabase tiruan) + 23 uji database.

| # | Integrasi | Status |
|---|---|---|
| 1 | Database + API (Supabase) | Skema & fungsi selesai (M1). Pencarian dari DB di build staging (M2) |
| 2 | Akun & login | UI masuk/daftar/verifikasi/reset + Akun saya (M2, build staging) |
| 3 | Ketersediaan & penguncian | **Selesai di server** (M1), 17 uji termasuk rebutan bersamaan |
| 4 | Payment gateway (Xendit, dipilih 12 Des 2026) | Struktur DB & webhook idempoten selesai. Edge Function + akun sandbox: M4 |
| 5 | Notifikasi | Antrean notifikasi in-app/email di DB. Pengirim email: M7 |
| 6 | E-ticket & check-in | **QR aman + fungsi check-in selesai** (M1). Layar pemindai: M3/M5 |
| 7 | Dasbor mitra | Fungsi & RLS siap. UI: M5 |
| 8 | Panel admin | Fungsi verifikasi/moderasi/peran siap. UI: M6 |
| 9–11 | Aset 3D asli, analitik, legal | Belum |

---

## Rencana awal (v2)

Versi v2 saat ini adalah **frontend demo**. Semua permintaan, reservasi, dan pesanan hanya disimpan di
browser pengguna (`localStorage`) dan selalu diberi label "demo". Tidak ada server, database, atau pembayaran.
Daftar di bawah adalah yang harus dibangun sebelum transaksi nyata. Urutan = prioritas.

| # | Integrasi | Untuk apa | Catatan |
|---|---|---|---|
| 1 | **Database + API** (mis. PostgreSQL / Supabase) | Venue, klub, meja, acara, kursi, harga, ketersediaan | Ganti file data demo di `app/src/js/data/` dengan panggilan API. Isi `apiBase` di `config.js`. |
| 2 | **Akun & login** (OTP WhatsApp/SMS atau email) | Tamu melihat pesanan, mitra masuk dasbor | Halaman "Aktivitas saya" saat ini lokal di perangkat. |
| 3 | **Ketersediaan & penguncian** | Mencegah 2 orang memesan meja/kursi yang sama | Penahanan kursi 10 menit saat checkout harus dikunci di server, bukan di browser. |
| 4 | **Payment gateway berlisensi BI** (mis. Midtrans, Xendit, DOKU) | Deposit meja, tiket, DP sewa venue | Semua kunci rahasia hanya di server. Frontend hanya memakai client key / token sesi. Gunakan webhook untuk status bayar. |
| 5 | **Notifikasi**: WhatsApp Business API + email transaksional | Konfirmasi, pengingat, e-ticket | Template pesan perlu disetujui Meta. |
| 6 | **E-ticket & check-in** | Kode QR unik + pemindai di pintu | Kode di versi demo hanya contoh visual. |
| 7 | **Dasbor mitra** | Kalender, denah, konfirmasi, check-in, laporan, penagihan komisi | Saat ini mockup di halaman Mitra. |
| 8 | **Panel admin VENOVIA** | Verifikasi mitra, moderasi, dukungan | — |
| 9 | **Aset 3D/360 asli** | Denah asli + foto 360° per venue untuk kalibrasi POV | Mesin POV sudah membaca koordinat denah; tinggal data asli. |
| 10 | **Analitik** (mis. GA4 / Plausible) + banner persetujuan | Mengukur konversi | Ikuti UU PDP. |
| 11 | **Legal** | PSE Kominfo, syarat & ketentuan, kebijakan privasi, kebijakan refund | Wajib sebelum menerima pembayaran. |

## Aturan keamanan

- Tidak ada secret key, password database, atau token admin di folder `app/` (semua yang di sana bisa dilihat publik).
- Harga dan total pembayaran **dihitung ulang di server**; jangan percaya angka dari browser.
- Validasi form di browser hanya untuk kenyamanan, server wajib memvalidasi ulang.

## Di mana kode demo yang perlu diganti

| File | Ganti dengan |
|---|---|
| `app/src/js/core/util.js` → `store` | API pesanan & favorit per akun |
| `app/src/js/data/clubs.js` → `tableStatus()` | API ketersediaan meja per tanggal |
| `app/src/js/data/events.js` → `seatSold()` | API status kursi + penahanan |
| `app/src/js/pages/*-detail.js`, `checkout.js` (bagian `modal(...)` / "demo") | Panggilan API + alur pembayaran |
