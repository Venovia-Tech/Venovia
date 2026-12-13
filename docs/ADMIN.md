# Konsol admin (M6)

Halaman: `admin/` (hanya mode live). Kode: `app/src/js/pages/admin-console.js`. Database: migrasi `20261213001400_admin_console.sql` (staging `09-konsol-admin.sql`).
Admin pertama dibuat manual lewat SQL (`10-jadikan-saya-admin.sql`); setelah itu admin memberi peran lain dari tab Pelanggan.

## Peran (ditegakkan di database, bukan di tampilan)
| Peran | Bisa |
|---|---|
| admin | semua, termasuk penangguhan mitra, sorotan beranda, konten beranda, log audit, peran staf |
| finance | ringkasan, pesanan, pembayaran & rekonsiliasi, refund, aturan & laporan komisi, settlement |
| moderator | verifikasi mitra & dokumen, tinjau/tayangkan/tolak listing, ulasan |
| support | pelanggan, pesanan (batalkan), tiket bantuan |

## Fungsi baru
`my_staff_roles`, `admin_overview`, `admin_partners`, `admin_suspend_partner`, `admin_listings`, `admin_set_listing_status` (diganti: tayang wajib mitra terverifikasi, tolak wajib alasan, audit + notifikasi), `admin_feature_listing`, `admin_bookings`, `admin_customers`, `admin_commission_rules`, `admin_support_requests`, `admin_reviews`, `admin_moderate_review`, trigger audit `site_content`.
Kebijakan `commission_rules_read` diperketat: tarif khusus mitra hanya terlihat mitra itu dan staf.

## Alur penting
- Verifikasi mitra: periksa dokumen (signed URL 2 menit) → terima/tolak dokumen → verifikasi / minta perbaikan.
- Listing: hanya moderator/admin yang menayangkan. Mitra ditangguhkan → listing tayangnya turun ke tinjauan.
- Komisi: tarif baru tidak bisa mundur; transaksi lama memakai tarif saat dibuat; penyesuaian per transaksi tercatat permanen.
- Refund: diajukan → disetujui/ditolak keuangan → diproses (Xendit otomatis atau bukti transfer manual) → status dari webhook/server.
- Settlement: draf per periode (maks 62 hari) → disetujui → diproses → dibayar (wajib no. bukti).

## Tes
- DB: `supabase/tests/admin-console.test.mjs` (5 tes; total 55/55).
- UI live (Supabase tiruan): 3 tes admin (total 20/20).

## Belum
- Blokir akun pelanggan (butuh Supabase Auth Admin API di Edge Function) belum ada.
- Ekspor CSV laporan belum ada.
- Konten beranda tersimpan di database, tetapi beranda belum membacanya (beranda masih statis).
