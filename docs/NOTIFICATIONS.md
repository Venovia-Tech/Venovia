# Notifikasi (M7)

Tiga saluran:
1. **Di aplikasi** (selalu): tabel `notifications`, tab Notifikasi di `saya/`. Aktif tanpa konfigurasi.
2. **Email transaksional** via Resend: Edge Function `notifications-dispatch`. Butuh konfigurasi.
3. **WhatsApp** (opsional) via Fonnte: hanya untuk pengguna yang mencentang persetujuan di profil, dan hanya jenis penting (konfirmasi, persetujuan venue, pembatalan, refund selesai, permintaan baru untuk mitra).

## Cara kerja
- Database menulis notifikasi dengan `email_status = 'queued'` (pemesanan, pembayaran, refund, verifikasi mitra, moderasi listing, settlement).
- `notifications-dispatch` dipanggil terjadwal → `claim_notifications` (aman paralel, coba ulang maks 3×, macet >15 menit diambil ulang) → kirim → `finish_notification`.
- Tanpa provider email: status `skipped` (tidak hilang dari aplikasi).
- Tautan di email selalu ke situs sendiri (`SITE_PUBLIC_URL`), isi di-escape.

## Mengaktifkan (staging lalu production)
1. Jalankan migrasi `20261213001500_notifications.sql` (staging: `11-notifikasi.sql`).
2. Deploy fungsi: `supabase functions deploy notifications-dispatch` (verify_jwt=false, sudah di `config.toml`).
3. Secrets (Dashboard → Edge Functions → Secrets): `NOTIFY_CRON_SECRET` (acak panjang), `SITE_PUBLIC_URL`, lalu bila siap email: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` (domain terverifikasi di Resend, mis. `VENOVIA <noreply@venovia.id>`). WhatsApp opsional: `WHATSAPP_PROVIDER=fonnte`, `FONNTE_TOKEN`.
4. Jadwal: Dashboard → Integrations → Cron → job baru tiap 2 menit, tipe HTTP request, POST ke `https://<ref>.supabase.co/functions/v1/notifications-dispatch`, header `x-cron-secret: <NOTIFY_CRON_SECRET>`.
   Cara yang dipakai di staging (SQL, rahasia di Vault, tidak pernah ditulis di kode):
   ```sql
   create extension if not exists pg_net;
   select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'), 'notify_cron_secret');
   select cron.schedule('notifications-dispatch', '*/2 * * * *', $$
     select net.http_post(url := 'https://<ref>.supabase.co/functions/v1/notifications-dispatch',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
         (select decrypted_secret from vault.decrypted_secrets where name='notify_cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 20000);
   $$);
   ```
   Lalu salin nilai `notify_cron_secret` (Dashboard → Project Settings → Vault) ke Edge Function secret `NOTIFY_CRON_SECRET`.
5. Pantau: respons fungsi berisi jumlah terkirim/dilewati/gagal; `admin_notification_stats()` untuk staf.

## Status
- Antrean & aturan coba ulang: **teruji** (DB test `notifications.test.mjs`).
- Template email & normalisasi nomor WA: **teruji** (edge-core test).
- Pengiriman nyata Resend/Fonnte: **menunggu konfigurasi** (belum pernah dikirim sungguhan).
