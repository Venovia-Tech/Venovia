# VENOVIA — Backend (Supabase / PostgreSQL)

Status: **Milestone 1 — database + mesin booking, teruji di PostgreSQL lokal.**
Belum diterapkan ke project Supabase mana pun. Situs (`app/`) belum memakai backend ini (itu Milestone 2–3).

## Isi folder

| Path | Isi |
|---|---|
| `migrations/` | 8 migrasi SQL berurutan (skema, mesin booking, RLS, data referensi, cron) |
| `dev/build-seed.mjs` | Membangkitkan `dev/seed-dev.sql` dari data demo situs (`app/src/js/data`) |
| `dev/seed-dev.sql` | **Data contoh fiktif** (30 mitra, 12 venue, 8 klub, 12 acara, 2.582 kursi). Hanya untuk dev/staging |
| `tests/` | Shim Supabase untuk uji lokal + 17 uji otomatis |

## Menjalankan uji (lokal / CI)

Butuh PostgreSQL 16+ (dengan contrib: `pgcrypto`, `btree_gist`) dan Node 18+.

```bash
cd supabase
npm ci
PGHOST=localhost PGUSER=postgres PGPASSWORD=... npm test   # buat DB uji dari nol, lalu jalankan 17 uji
```

GitHub Actions (`.github/workflows/ci.yml`) menjalankan ini otomatis di setiap push ke `development`.

## Yang diuji (17/17 lulus)

1. 20 pelanggan berebut meja yang sama bersamaan → tepat 1 berhasil
2. Harga & deposit dihitung server dari database
3. Idempotensi: 5 permintaan paralel dengan kunci sama → 1 booking
4. Jumlah tamu > kapasitas ditolak
5. Hold kedaluwarsa dilepas → meja bisa dipesan orang lain
6. Maks. 3 hold aktif per pelanggan (anti-penimbunan)
7. 15 pelanggan berebut kursi bernomor sama → tepat 1 berhasil
8. Kuota tiket 5, 12 pembeli bersamaan → tepat 5 terjual
9. Pelanggan tidak bisa menulis booking/inventaris langsung
10. Status lunas hanya dari webhook terverifikasi (service role); tanda tangan salah, jumlah salah, dan event ganda ditolak
11. QR: token acak 256-bit, hanya pemilik yang bisa membaca; check-in sekali; QR palsu & venue lain ditolak
12. RLS: pelanggan/mitra hanya melihat datanya sendiri; data sensitif mitra tidak publik
13. Mitra tidak bisa menayangkan listing sendiri, mengubah rating, sorotan, atau status verifikasi
14. Sewa venue: dua persetujuan bersamaan untuk jadwal bentrok → hanya 1 berhasil
15. Pembatalan melepas kursi; pembayaran yang masuk terlambat → refund otomatis
16. Tanpa login tidak bisa memesan
17. Stres: 5 putaran persetujuan sewa bersamaan → selalu tepat 1, tanpa deadlock

## Konsep penting

- **Booking terpadu** (`bookings`) untuk 3 pilar, status: draft, pending, held, awaiting_payment, confirmed, cancelled, expired, completed, refunded.
- **Penahanan inventaris** (`inventory_holds`): hold aktif dan booking terkonfirmasi mengunci sumber daya lewat
  *unique index* (meja per sesi, kursi) dan *exclusion constraint* (periode sewa ruang). Kuota tiket tanpa kursi
  dikunci per baris (`SELECT … FOR UPDATE`). Jadi kunci dijamin oleh database, bukan oleh browser.
- **Harga** selalu dihitung di fungsi SQL (`hold_table`, `hold_tickets`, `quote_venue`).
- **Pembayaran**: `prepare_payment` (jumlah dari server) → Edge Function membuat invoice Xendit →
  webhook Xendit → Edge Function memverifikasi token → `process_payment_event` (idempoten). Kembali dari halaman bayar
  **tidak** mengubah status.
- **Komisi** (`commission_rules`): meja 10% dari deposit (diakui saat check-in), sewa venue 5% maks. Rp5 jt
  (diakui saat acara ditandai selesai). Komisi tiket acara belum ditentukan → tidak dihitung.
- **QR**: token acak; database hanya menyimpan hash SHA-256 untuk validasi. Token mentah hanya bisa dibaca pemilik booking.

## Menerapkan ke Supabase (belum dilakukan — butuh persetujuan)

1. Pakai project **staging** terpisah dulu, bukan produksi.
2. Terapkan `migrations/*.sql` berurutan (Supabase CLI `supabase db push`, atau MCP `apply_migration`).
3. Untuk staging: jalankan `dev/seed-dev.sql`. **Jangan** di produksi.
4. Admin pertama (sekali, dari SQL editor dashboard, setelah akun admin mendaftar):
   `insert into public.staff_roles (user_id, role) select id, 'admin' from auth.users where email = '<email admin>';`
5. Pastikan pg_cron aktif (migrasi 8 menjadwalkan pelepasan hold tiap menit).
