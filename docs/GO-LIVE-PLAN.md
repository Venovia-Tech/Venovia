# Rencana pindah ke production (go-live)

Status saat ini: semua fitur ada di branch `development`, preview di Cloudflare (`https://venovia.dimzindra0.workers.dev`) memakai Supabase **staging**. Website live (`main`, GitHub Pages) **tidak** diubah. Langkah di bawah hanya dijalankan setelah pemilik menyetujui.

## Tahap 0 — Syarat sebelum mulai (pemilik)
- [ ] Uji di preview selesai dan disetujui: tamu (daftar → cari → pesan → bayar simulasi → QR), mitra (daftar → verifikasi → listing tayang → scan QR), admin (verifikasi, komisi, refund, settlement).
- [ ] Akun Xendit bisnis **terverifikasi**; sandbox sudah diuji (bayar + refund) di staging.
- [ ] Syarat & Ketentuan dan Kebijakan Privasi ditinjau ahli hukum; nama badan usaha, alamat, kontak resmi diisi.
- [ ] Domain diputuskan (mis. `venovia.id`) — opsional, bisa menyusul.
- [ ] Email pengirim (Resend) dengan domain sendiri terverifikasi.

## Tahap 1 — Siapkan database production (`venovia-production`, ±30 menit)
1. Buat file skema: `bash supabase/scripts/bundle-production.sh > venovia-production.sql` (migrasi 1–15, **tanpa** data demo, simulator pembayaran dimatikan). Sudah diuji pada database kosong.
2. Jalankan file itu sekali di SQL Editor proyek production.
3. Aktifkan ekstensi `pg_cron` dan `pg_net`; jadwal otomatis (hold kedaluwarsa, auto-complete, pembayaran kedaluwarsa) dibuat oleh migrasi 8. Jadwal notifikasi: salin SQL dari `docs/NOTIFICATIONS.md` (bagian Cron) dengan ref production.
4. Daftar akun admin di situs, lalu jalankan `10-jadikan-saya-admin.sql` dengan email admin.
5. Paket Supabase: Pro disarankan (backup harian + Point-in-Time Recovery, tidak di-pause).

## Tahap 2 — Fungsi & rahasia
1. Deploy 5 Edge Function: `payments-create`, `payments-simulate`, `refunds-process`, `payments-webhook` (tanpa JWT), `notifications-dispatch` (tanpa JWT).
2. Isi Secrets (Dashboard → Edge Functions → Secrets) — pemilik sendiri, tidak lewat chat:
   - `PAYMENTS_PROVIDER=xendit`, `XENDIT_SECRET_KEY` (awalan `xnd_production_`), `XENDIT_CALLBACK_TOKEN`
   - `PAYMENTS_LIVE_APPROVED=yes` **hanya setelah pemilik menyetujui pembayaran live**
   - `SITE_ORIGINS`, `SITE_BASE_PATH`, `SITE_PUBLIC_URL`
   - `NOTIFY_CRON_SECRET` (nilai sama dengan Vault `notify_cron_secret`), `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`, opsional `WHATSAPP_PROVIDER=fonnte`, `FONNTE_TOKEN`
3. Xendit mode **Live** → Settings → Webhooks: URL invoice paid & refund = `https://<ref-production>.supabase.co/functions/v1/payments-webhook`.
4. Supabase Auth → URL Configuration: Site URL + Redirect URL = alamat situs production.

## Tahap 3 — Situs production
1. Buat `app/.env.production-live` (URL + kunci publishable proyek production; tidak ada kunci rahasia).
2. Pilihan hosting (rekomendasi: Cloudflare, Worker kedua bernama `venovia-prod` dari branch `main`): build `npm run build:production`, domain sendiri di Cloudflare.
   GitHub Pages tetap bisa dipakai sebagai cadangan mode demo.
3. Merge `development` → `main` **hanya dengan persetujuan tertulis pemilik**. Cadangan: branch `cadangan-live-sebelum-v2` dan commit `main` sebelum merge.

## Tahap 4 — Uji asap production (sebelum diumumkan)
- [ ] 1 transaksi tiket Rp10.000 dengan kartu/QRIS asli → status lunas lewat webhook → QR terbit → scan oleh mitra.
- [ ] Refund transaksi itu dari Admin → dana kembali → status refund selesai.
- [ ] Rekonsiliasi dan laporan komisi menampilkan angka benar (tiket 5%, meja 10% deposit, venue 5% maks Rp5 jt).
- [ ] Email notifikasi masuk (cek folder spam).
- [ ] Mitra pertama diverifikasi dan listing asli tayang; data demo tidak ada di production.

## Rollback
- Situs: kembalikan `main` ke commit sebelum merge (atau branch cadangan) → GitHub Pages/Cloudflare build ulang otomatis.
- Pembayaran: hapus `PAYMENTS_LIVE_APPROVED` → semua pembayaran baru ditolak seketika, transaksi lama tetap tercatat.
- Database: PITR (paket Pro) atau backup harian.
