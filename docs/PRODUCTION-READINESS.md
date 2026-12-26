# Checklist kesiapan produksi VENOVIA

Status per 13 Des 2026, branch `development`. Website live (`main`) belum diubah; tidak ada rilis tanpa persetujuan pemilik.

Label:
- **TERUJI**: ada tes otomatis yang lulus (database lokal PostgreSQL, atau UI dengan Supabase tiruan) dan CI hijau.
- **BELUM DIUJI PENUH**: kode lengkap, tapi belum dicoba ujung-ke-ujung di staging sungguhan.
- **DEMO**: hanya tampilan / data contoh.
- **MENUNGGU KONFIGURASI**: butuh akun/kunci dari pemilik.

## Fitur
| Area | Status | Catatan |
|---|---|---|
| Database, RLS, mesin booking anti-dobel (meja, kursi, venue) | TERUJI | 59 tes DB; uji paralel |
| Pencarian dari database | TERUJI | |
| Daftar/masuk/verifikasi email/reset sandi | BELUM DIUJI PENUH | Butuh Site URL & redirect di Supabase Auth |
| Checkout 3 pilar + QR e-ticket + check-in | TERUJI (DB + UI tiruan) | Belum dicoba di staging |
| Pembayaran simulator (staging) | TERUJI | Bukan uang sungguhan |
| Pembayaran Xendit sandbox (invoice, webhook, refund) | MENUNGGU KONFIGURASI | Kunci sandbox + callback token |
| Pembayaran live | MENUNGGU PERSETUJUAN | Diblok kode kecuali `PAYMENTS_LIVE_APPROVED=yes` |
| Komisi (tiket 5%, meja 10% deposit, venue 5% maks Rp5 jt), riwayat tarif | TERUJI | |
| Refund, settlement, rekonsiliasi | TERUJI (DB) | Transfer ke mitra masih manual (no. bukti) |
| Dashboard mitra | TERUJI (DB + UI tiruan) | |
| Konsol admin per peran | TERUJI (DB + UI tiruan) | |
| Detail listing mitra dari database | TERUJI (UI tiruan) | |
| Notifikasi di aplikasi | TERUJI | |
| AI WhatsApp: database, alat AI, webhook, dashboard | TERUJI (DB lokal + UI) | Lihat AI-WHATSAPP.md |
| AI WhatsApp: sambungan Claude dan Meta sungguhan | MENUNGGU KONFIGURASI | Kunci Claude + kredensial Meta; belum pernah dicoba dengan layanan asli |
| Email / WhatsApp | MENUNGGU KONFIGURASI | Resend / Fonnte |
| Tur 3D | DEMO (ilustrasi) | Hanya listing demo; listing mitra tanpa 3D palsu |
| Listing & data di situs live sekarang | DEMO | Semua fiktif, berlabel demo |
| Syarat & ketentuan, kebijakan privasi | DRAF DIBUAT | Halaman `syarat/` & `privasi/` (berlabel draf); wajib ditinjau ahli hukum, isi badan usaha/kontak |

## Sebelum go-live (urut)
Rencana rinci per tahap + rollback: `docs/GO-LIVE-PLAN.md`.

1. [ ] Semua file SQL staging dijalankan; uji ujung-ke-ujung di preview (daftar → cari → pesan → bayar simulator → QR → check-in; mitra daftar → admin verifikasi → listing tayang; refund; settlement).
2. [ ] Xendit sandbox: kunci di Supabase secrets, webhook URL di dashboard Xendit, uji bayar + refund.
3. [ ] Email: domain pengirim terverifikasi (Resend), Cron dispatch aktif.
4. [ ] Project Supabase production (`venovia-production`) disiapkan: jalankan migrasi 1–15 **tanpa** seed demo, buat admin pertama, set Auth URL, secrets, Cron. Backup harian (paket Pro untuk PITR disarankan).
5. [ ] Domain: beli/arahkan `venovia.id` (lihat di bawah).
6. [ ] Hapus/arsipkan data demo atau tandai jelas; ganti kontak resmi di `app/src/js/config.js`.
7. [ ] T&C, privasi, kebijakan refund ditinjau hukum dan dipasang.
8. [ ] Akun Xendit bisnis terverifikasi → pemilik menyetujui pembayaran live → `PAYMENTS_LIVE_APPROVED=yes`, kunci `xnd_production_`.
9. [ ] Pemilik menyetujui rilis → merge `development` ke `main` (atau deploy production terpisah).

## Domain sendiri (disiapkan)
- Situs membaca `VITE_SITE_BASE`. GitHub Pages sekarang: `/Venovia/`. Domain sendiri / Cloudflare: `/`.
- Untuk `venovia.id`: arahkan DNS ke host (Cloudflare atau GitHub Pages + file `CNAME`), build dengan `VITE_SITE_BASE=/`, lalu tambahkan domain ke Supabase Auth (Site URL + Redirect URLs), `SITE_ORIGINS`, `SITE_PUBLIC_URL`, dan URL redirect Xendit.

## Rahasia (tidak pernah di kode/GitHub)
Supabase Edge Function secrets: `PAYMENTS_PROVIDER`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`, `PAYMENTS_LIVE_APPROVED`, `SITE_ORIGINS`, `SITE_BASE_PATH`, `SITE_PUBLIC_URL`, `NOTIFY_CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `FONNTE_TOKEN`. Template: `supabase/functions/.env.example`. Frontend hanya memuat kunci publishable (`app/.env.example`).
