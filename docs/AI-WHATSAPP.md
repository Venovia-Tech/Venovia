# VENOVIA AI Operations: WhatsApp + Claude

Panduan memasang, menguji, dan menjalankan AI WhatsApp VENOVIA. Fakta Meta dan harga dicek 26 Desember 2026. Meta sering mengubah tampilan dan aturannya.

## 1. Cara kerja

```
Pelanggan (WhatsApp) → Meta → whatsapp-webhook → database Supabase ← website VENOVIA
                                     │                 ↑
                                     └→ Claude API ────┘ (hanya lewat 8 alat)
Admin → admin/operasi.html → fungsi database ops_* dan whatsapp-admin
Supabase Cron (tiap menit) → whatsapp-dispatch: konfirmasi reservasi, percobaan ulang, percakapan terlewat
```

Website dan WhatsApp memakai mesin reservasi yang sama (`hold_table`), jadi satu meja tidak bisa dipesan dua kali.

| Permintaan | Tabel |
|---|---|
| venues, clubs, payments | `venues`, `clubs`, `payments` (sudah ada) |
| tables | `club_tables` (sudah ada) |
| availability | `club_sessions` + `inventory_holds` (sudah ada, dihitung langsung) |
| reservations | `bookings` (sudah ada, ditambah `conversation_id`) |
| admins | `staff_roles` (sudah ada) |
| customers, conversations, messages, ai_logs | baru, migrasi 17 |

### Yang ditegakkan oleh kode, bukan oleh instruksi AI

- Nominal rupiah atau kode pesanan yang tidak ada di database ditahan. AI diberi satu kesempatan memperbaiki, lalu percakapan diserahkan ke admin.
- Reservasi hanya bisa dibuat bila kode meja dan depositnya sudah disebut di pesan sebelumnya. Bila harga berubah, reservasi ditolak.
- "Terkonfirmasi" hanya dari status database setelah pembayaran sah.
- Pelanggan dikenali dari nomor WhatsApp yang dikirim Meta, bukan dari isi pesan.
- Saat admin mengambil alih, jawaban AI yang sedang disiapkan dibatalkan.

Pemeriksa ini tidak menangkap semua kesalahan kalimat, misalnya fasilitas yang salah disebut. Karena itu mulai dari mode uji.

## 2. Kredensial

Isi di **Supabase → Edge Functions → Secrets**. Jangan pernah menaruhnya di repository, frontend, atau chat.

| Nama | Dari mana | Wajib untuk |
|---|---|---|
| `ANTHROPIC_API_KEY` | platform.claude.com → API keys | AI menjawab |
| `WHATSAPP_ACCESS_TOKEN` | Meta Business Settings → System users (token permanen) | Kirim pesan |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta App → WhatsApp → API Setup | Kirim pesan |
| `WHATSAPP_APP_SECRET` | Meta App → App settings → Basic | Terima pesan |
| `WHATSAPP_VERIFY_TOKEN` | Teks acak buatan sendiri | Mendaftarkan webhook |
| `WHATSAPP_CRON_SECRET` | Teks acak buatan sendiri | Konfirmasi otomatis |
| `WHATSAPP_GRAPH_VERSION` | Opsional, bawaan `v26.0` | |
| `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN` | Dashboard Xendit | Tautan bayar (tahap berikutnya) |

Model bawaan Claude Opus 5.6 mewajibkan Anthropic menyimpan data 30 hari. Model bisa diganti di dashboard.

## 3. Uji tanpa WhatsApp (mulai dari sini)

1. Isi `ANTHROPIC_API_KEY`.
2. Buka `admin/operasi.html` dengan akun admin, lalu menu **Uji coba AI**.
3. Tulis seperti pelanggan. AI hanya bisa memesan klub DEMO di sini, dan pembayarannya disimulasikan.

## 4. Uji dengan nomor tes gratis dari Meta

Nomor VENOVIA yang sekarang belum disentuh pada langkah ini.

1. Buka developers.facebook.com → **Create App** → jenis **Business** → tambahkan **WhatsApp**.
2. Di **API Setup**, Meta memberi nomor tes. Tambahkan nomor pribadimu sebagai penerima.
3. Salin Phone number ID dan token ke Secrets. Token sementara di halaman itu cepat kedaluwarsa, jadi buat token System User untuk pemakaian tetap.
4. **Configuration → Webhook**: isi alamat dari dashboard (**Pengaturan AI → Kesiapan sambungan**) dan Verify token yang sama dengan `WHATSAPP_VERIFY_TOKEN`.
5. Langganan (subscribe) field **messages**.
6. Di **Pengaturan AI**, masukkan nomor pribadimu sebagai nomor uji, pilih mode **Uji**, lalu simpan.
7. Kirim pesan ke nomor tes.

## 5. Nomor VENOVIA yang sudah dipakai (Coexistence)

Coexistence membuat satu nomor dipakai bersamaan di aplikasi WhatsApp Business dan di API. **Belum diperiksa apakah nomor VENOVIA memenuhi syarat, dan nomor itu belum tersambung.**

- Penyambungan harus lewat Embedded Signup milik Solution Partner atau Tech Provider resmi Meta. Meta App biasa milik sendiri tidak bisa melakukannya.
- Nomor harus memakai aplikasi **WhatsApp Business**, bukan WhatsApp biasa.
- Aplikasinya harus dibuka minimal sekali tiap 13 hari.
- Broadcast list di aplikasi tidak bisa dipakai lagi.
- Selain `messages`, langganan juga field `smb_message_echoes`. Dengan itu AI tahu saat tim membalas dari HP dan berhenti sementara.

Pilihan bila Coexistence tidak bisa: nomor kedua khusus AI. **Jangan memindahkan nomor tanpa persetujuan pemilik.** Migrasi penuh membuat nomor tidak bisa lagi dipakai di aplikasi HP.

Bila memakai partner, pastikan mereka memberi akses Cloud API langsung milik Meta. Partner dengan alamat API sendiri butuh penyesuaian kode.

## 6. Pengirim terjadwal

Ganti `<REF>`, simpan rahasia yang sama di Vault, lalu jalankan di SQL Editor:

```sql
select vault.create_secret('<isi WHATSAPP_CRON_SECRET>', 'whatsapp_cron_secret');
select cron.schedule('whatsapp-dispatch', '* * * * *', $$
  select net.http_post(
    url := 'https://<REF>.supabase.co/functions/v1/whatsapp-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_cron_secret')),
    body := '{}'::jsonb) $$);
```

## 7. Deployment

1. Jalankan migrasi 17, 18, dan 19 berurutan.
2. Deploy `whatsapp-webhook` dan `whatsapp-dispatch` dengan verifikasi JWT **mati**, `whatsapp-admin` dengan verifikasi JWT **hidup** (lihat `supabase/config.toml`).
3. Isi Secrets dan jadwalkan pengirim.
4. Mode AI bawaan adalah **Mati**. Urutannya: Uji coba AI, mode Uji, lalu Aktif.

Production memerlukan persetujuan pemilik. Kembali ke keadaan semula: pilih mode **Mati**. Website tidak terpengaruh.

## 8. Biaya

- **Claude:** dibayar per pemakaian. Perkiraannya tampil di Ringkasan dan Laporan.
- **WhatsApp:** sejak 1 Oktober 2026, 1.000 pesan layanan pertama per nomor per bulan gratis, selebihnya berbayar. Metode pembayaran di Meta harus terisi.

## 9. Batas yang diketahui

- Meta hanya mengizinkan balasan bebas dalam 24 jam sejak pesan terakhir pelanggan. Template untuk di luar itu belum dibuat, jadi konfirmasi yang terlambat ditandai gagal di dashboard.
- AI tidak membaca gambar atau pesan suara. AI akan meminta pelanggan menulis.
- AI memesan meja klub. Sewa venue dan tiket acara diarahkan ke website.
- Pelanggan yang menyembunyikan nomornya (username WhatsApp) tetap dijawab, tetapi reservasinya diselesaikan admin.
- Riwayat chat lama dari aplikasi HP tidak diimpor.

## 10. Tes

```bash
cd supabase && npm test                 # database, mesin AI, format WhatsApp
cd app && npm run test:live             # dashboard dengan server tiruan
cd app && node scripts/ops-realdb.mjs   # dashboard dengan Postgres lokal
```

Claude dan WhatsApp di tes adalah tiruan. Sambungan sungguhan baru bisa diuji setelah kredensial diisi.
