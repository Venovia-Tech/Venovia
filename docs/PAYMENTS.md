# Pembayaran, komisi & settlement

Status per 13 Des 2026 (branch `development`).

| Bagian | Status |
|---|---|
| Fungsi database (prepare_payment, webhook idempoten, refund, settlement, rekonsiliasi, komisi dinamis) | **Selesai & teruji** (uji database `supabase/tests/payments-commission.test.mjs`) |
| Edge Functions `payments-create`, `payments-webhook`, `payments-simulate`, `refunds-process` | Selesai, lulus cek tipe Deno + uji logika inti. **Belum diuji ke API Xendit** (menunggu kunci sandbox) |
| Simulator pembayaran (staging) | Selesai. Hanya aktif bila `PAYMENTS_PROVIDER=simulator` **dan** `app_settings.payments.simulator_enabled = true` |
| Pembayaran live | **Nonaktif.** Kunci `xnd_production_…` ditolak sampai `PAYMENTS_LIVE_APPROVED=yes` (hanya setelah pemilik menyetujui) |

## Alur

1. Pelanggan menahan meja, tiket, atau venue. Inventaris dikunci di database.
2. Tombol **Bayar** memanggil Edge Function `payments-create` dengan JWT pelanggan.
   - Fungsi memanggil `prepare_payment`. Jumlah tagihan dihitung di database, tidak pernah dari browser.
   - Untuk Xendit, fungsi membuat invoice lewat `POST /v2/invoices`, lalu menyimpan id dan URL invoice (`attach_payment_provider_ref`).
3. Pelanggan membayar di halaman Xendit, lalu kembali ke `saya/pesanan.html`. Halaman kembali ini **tidak** mengubah status apa pun.
4. Xendit mengirim webhook ke `payments-webhook`.
   - Header `x-callback-token` dibandingkan dengan `XENDIT_CALLBACK_TOKEN` secara waktu-konstan.
   - Event dicatat di `payment_events`, unik per `invoice:<id>:<status>`, jadi event ganda diabaikan.
   - Hanya event yang sah dan jumlahnya cocok yang mengonfirmasi booking, menerbitkan QR, dan mencatat komisi.
5. Jika pembayaran masuk terlambat (inventaris sudah dilepas), refund dibuat otomatis.

## Komisi (keputusan 13 Des 2026)

| Layanan | Aturan awal | Basis | Kapan diakui |
|---|---|---|---|
| Tiket acara | 5% | `ticket_total`: harga tiket terjual | saat check-in |
| Meja & VIP | 10% | `deposit`: deposit yang **benar-benar dibayar**, bukan min. spend | saat check-in |
| Sewa venue | 5%, maks. Rp5 jt (aturan lama, tidak diubah) | `booking_total` | saat acara selesai |

- **Ubah aturan:** gunakan `admin_set_commission_rule(pillar, partner_id|null, basis, rate_bps, cap, mulai_berlaku, catatan)`. Fungsi ini khusus admin/keuangan.
  - Aturan lama ditutup, bukan dihapus, jadi riwayatnya tetap ada.
  - Aturan tidak boleh berlaku surut.
  - Aturan per mitra mengalahkan aturan umum.
- **Transaksi lama** menyimpan tarif yang berlaku saat transaksi dibuat (`commissions.rate_bps`), jadi tidak ikut berubah.
- **Per transaksi:** `admin_override_commission(booking, rate_bps, cap, alasan)`. Setiap perubahan tercatat di `commission_adjustments` (tidak bisa diubah/dihapus). Komisi yang sudah masuk settlement terkunci.
- **Hal yang perlu persetujuan pemilik:** tarif baru untuk sewa venue. Default tetap 5% maks. Rp5 jt.

## Refund

- `cancel_booking` membuat permintaan refund.
- Admin/keuangan memutuskan dengan `admin_decide_refund`.
- Refund diproses lewat Edge Function `refunds-process`:
  - **Xendit:** memanggil API Refund. Hasil akhirnya datang lewat webhook `refund.*`.
  - **Simulator:** langsung selesai.
  - **Transfer manual:** isi `manual_transfer_ref`.
- Saat refund selesai (`record_refund_result`, khusus server):
  - `amount_refunded` bertambah.
  - Status pembayaran menjadi refunded atau partially_refunded.
  - Booking yang dibatalkan dan sudah dikembalikan penuh menjadi `refunded`.
  - Komisi yang belum disettle dibatalkan.

## Settlement mitra & rekonsiliasi

- **Membuat settlement:** `admin_generate_payouts(awal, akhir)` membuat draf settlement per mitra.
  - Isinya: booking dengan komisi `earned`, atau booking selesai tanpa komisi, dalam periode itu (tanggal WIB).
  - Satu booking hanya bisa masuk satu settlement.
  - Rumus: neto = bruto (dibayar − dikembalikan) − komisi.
- **Status settlement:** `admin_update_payout` dengan alur draft → approved → processing → paid/failed. Mitra mendapat notifikasi di setiap perubahan.
- **Rekonsiliasi:** `admin_reconciliation(dari, sampai)` menampilkan:
  - total lunas;
  - refund selesai;
  - booking yang jumlah bayarnya tidak cocok dengan pembayaran;
  - event webhook yang ditolak atau bermasalah;
  - refund yang belum tuntas.
- **Laporan komisi:** `commission_report(dari, sampai, partner)` bisa dilihat admin/keuangan, atau anggota mitra untuk mitranya sendiri.

## Memasang Xendit

### A. Sandbox (bisa sekarang, sebelum verifikasi bisnis)

1. Daftar di dashboard.xendit.co, lalu pastikan mode **Test** aktif.
2. Buat kunci di **Settings → API Keys → Generate secret key**. Kunci sandbox berawalan `xnd_development_`.
   - Izin minimal: Money-in **Write** (invoice), Refund **Write**.
3. Di **Settings → Webhooks**:
   - Salin **Verification token**.
   - Isi URL **Invoice paid** dan **Refund** dengan `https://<project-ref>.supabase.co/functions/v1/payments-webhook`.
4. Di Supabase (Dashboard → Edge Functions → **Secrets**), isi:
   - `PAYMENTS_PROVIDER` = `xendit`
   - `XENDIT_SECRET_KEY` = kunci tadi
   - `XENDIT_CALLBACK_TOKEN` = verification token
   - `SITE_ORIGINS` = alamat preview, mis. `https://venovia.dimzindra0.workers.dev`
   - `SITE_BASE_PATH` = `/`
5. Kunci tidak pernah ditulis di kode, di GitHub, atau di chat.

### B. Production (nanti, setelah verifikasi bisnis & persetujuan pemilik)

1. Lakukan langkah yang sama di mode **Live** Xendit dan di proyek Supabase `venovia-production`.
2. Isi `PAYMENTS_LIVE_APPROVED=yes` hanya setelah pemilik menyetujui. Tanpa ini, kunci live ditolak fungsi.
3. Uji satu transaksi kecil (mis. Rp10.000), refund, dan rekonsiliasi sebelum dibuka ke publik.

## Deploy Edge Functions

Fungsi ada di `supabase/functions/`. `payments-webhook` dideploy dengan `verify_jwt = false` (lihat `supabase/config.toml`), karena Xendit tidak membawa JWT Supabase.

```
supabase functions deploy payments-create payments-simulate refunds-process --project-ref <ref>
supabase functions deploy payments-webhook --no-verify-jwt --project-ref <ref>
```

Contoh nilai secret ada di `supabase/functions/.env.example`. Contoh env situs ada di `app/.env.example`.
