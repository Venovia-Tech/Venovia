# Dashboard mitra (M5)

Halaman: `mitra/dashboard.html` (hanya mode live / staging). Kode: `app/src/js/pages/partner-portal.js`, komponen `app/src/js/core/dash.js`.
Database: migrasi `supabase/migrations/20261213001200_partner_portal.sql` (staging: `07-portal-mitra.sql`).

## Alur
1. Pengguna masuk → `my_partners()`. Belum punya akun mitra → formulir → `register_partner` (status `draft`, pengguna jadi `owner`).
2. Profil & verifikasi: isi data usaha (RLS `partners_update`), unggah dokumen ke bucket privat `partner-docs/<partner_id>/…` + baris `partner_documents`, lalu `submit_partner_verification` → `submitted`. Admin memutuskan lewat `admin_review_partner` (UI admin: M6).
3. Listing (venue / klub / acara): dibuat sebagai `draft` dengan `partner_id` mitra. RLS `can_manage_partner` membatasi ke mitra sendiri.
   - Venue: ruang (`venue_spaces`) + paket (`venue_packages`); `capacity_max`/`price_from` diperbarui otomatis.
   - Klub: meja (`club_tables`), sesi massal `partner_create_sessions`, tutup sesi.
   - Acara: kategori tiket, kursi bernomor `partner_generate_seats` (terkunci bila sudah ada pesanan).
   - Foto ke bucket publik `listing-media/<partner_id>/…`.
   - Status: mitra hanya bisa `draft ↔ pending_review` (wajib terverifikasi) dan `archived`. **Tayang (`published`) hanya oleh admin/moderator** (trigger `guard_listing_status`).
4. Pesanan: `partner_bookings` (filter status/jenis/cari). Terima/tolak permintaan venue `partner_respond_venue_request` (tamu diberi 48 jam bayar), batalkan `cancel_booking` (manajer+), tandai selesai `complete_booking`.
5. Ringkasan: `partner_dashboard` (angka dari transaksi nyata). Laporan: `partner_listing_performance`, `commission_report`, tabel `payouts` (pemilik/manajer).
6. Check-in: `mitra/scan.html` (`check_in`).

## Keamanan
- Semua pembatasan di server (RLS + fungsi SECURITY DEFINER yang cek `is_partner_member`). Frontend tidak dipercaya.
- Dokumen verifikasi privat; dibuka lewat signed URL 2 menit.
- Kontak tamu hanya terlihat di pesanan milik mitra itu.

## Tes
- DB: `supabase/tests/partner-portal.test.mjs` (5 tes; total 48/48).
- UI live (Supabase tiruan): 3 tes mitra di `app/scripts/test-live.mjs` (total 14/14).

## Belum (jujur)
- Belum diuji ke Supabase staging sungguhan (butuh URL preview + paste file 05–07).
- Listing baru dari database belum tampil di halaman detail publik (halaman detail masih memakai data demo berdasarkan slug) → M5b.
- Editor denah meja visual (drag) belum ada; meja diletakkan otomatis berbaris.
- Undangan anggota tim mitra (manager/staff) belum ada UI.

## M5b: detail listing dari database
- Fungsi `public_listing(kind, slug)` (migrasi 13, staging `08-detail-listing.sql`): satu panggilan untuk info tampilan venue/klub/acara. Publik hanya untuk listing tayang; pemilik/staf bisa pratinjau draf. Tidak mengembalikan data internal (partner_id, email).
- Frontend `app/src/js/core/live-listing.js`: di mode live, slug yang bukan data demo dimuat dari database lalu diubah ke bentuk data halaman (top-level await; build target es2022).
- Venue dari database: tanpa tur 3D preset (diganti catatan jujur). Acara: peta kursi disusun otomatis dari kursi yang dibuat mitra; pratinjau 3D tetap berlabel "ilustrasi dari peta kursi". Klub: denah dari posisi meja di database.
- Sebelum status asli termuat, meja klub dari database dianggap tidak tersedia (tanpa simulasi).
- Keterbatasan: seksi kursi sangat lebar (>60 kursi per baris) bisa keluar dari kanvas peta; editor denah visual belum ada.
