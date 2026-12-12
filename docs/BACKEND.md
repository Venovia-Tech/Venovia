# Integrasi backend yang masih diperlukan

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
