# VENOVIA — Blueprint UX (v3, Des 2026)

Dasar: audit Fase 1 + lima referensi (Peerspace, Tagvenue, SevenRooms, Fever, DICE).
Prinsip: **satu platform, tiga pilar, satu bahasa visual**. Lihat dulu (denah, POV 3D), baru pesan.

## 1. Sitemap

```
Beranda (/)
├── Venue (/venue/)                    Pilar A · Sewa venue
│   └── Detail venue (/venue/detail.html?id=)
├── Meja & VIP (/meja/)                Pilar B · Reservasi meja
│   └── Detail klub (/meja/detail.html?id=[&table=])
├── Acara (/acara/)                    Pilar C · Tiket acara
│   ├── Detail acara (/acara/detail.html?id=)
│   └── Checkout (/acara/checkout.html)
├── POV 3D (/pov/)                     Demo teknologi 3D
├── Cara Kerja (/#cara-kerja)          Bagian beranda: tamu · partner venue · penyelenggara
├── Partner (/mitra/)                  Halaman penjualan B2B (+ ?aud=klub|eo)
│   ├── Dasbor partner (/mitra/dashboard.html)   mode live
│   └── Scan check-in (/mitra/scan.html)          mode live
├── Masuk / Daftar (/masuk/, /masuk/?mode=daftar)
├── Akun & pesanan (/saya/, /saya/pesanan.html, /saya/bayar-simulasi.html)
├── Admin (/admin/)                    mode live, staf saja
├── Tentang (/tentang/) · Kontak (/kontak/) · Syarat (/syarat/) · Privasi (/privasi/)
└── 404
```

## 2. Navigasi

| Tempat | Isi |
|---|---|
| Header desktop | Logo · Venue · Meja & VIP · Acara · Cara Kerja · Partner · Masuk · **Daftar** (tombol utama) |
| Header HP | Logo · tombol menu → panel: Masuk/Daftar, grup *Jelajahi* (3 pilar + POV 3D), grup *VENOVIA* (Cara Kerja, Partner, Aktivitas, Bantuan) |
| Tab bar HP (bawah) | Beranda · Venue · Meja · Tiket (disembunyikan di halaman detail yang punya bar booking) |
| Footer | Jelajahi · Partner Venue · Penyelenggara · Bantuan · Perusahaan (+ media sosial bila diisi di `config.js`) |
| Mode live | "Masuk" → "Akun saya" dan "Daftar" disembunyikan setelah login |

## 3. Hierarki beranda

| # | Bagian | Tujuan | Referensi |
|---|---|---|---|
| 01 | Hero + pencarian (Pengalaman · Kota · Tanggal) + kota populer | Langsung jelas apa yang dilakukan VENOVIA | Peerspace, Fever |
| 02 | Tiga pilar (kartu foto besar) + 10 kategori cepat | Model bisnis terbaca dalam 5 detik | Peerspace |
| 03 | Venue pilihan (kapasitas, harga + satuan, waktu respons, tur 3D) | Bukti isi marketplace | Tagvenue |
| 04 | Acara editorial: 1 sorotan + 4 daftar bertanggal, chip filter | Penemuan acara | Fever, DICE |
| 05 | Pengalaman premium: klub & VIP + 3 nilai unik | Pembeda VENOVIA (denah + POV) | SevenRooms |
| 06 | Cara kerja per peran (tab) | Tamu, partner venue, EO paham alurnya | — |
| 07 | Partner: siapa saja + 3 syarat utama | Akuisisi mitra | Peerspace "host" |
| 08 | Akses awal (versi demo) | Kumpulkan minat sebelum transaksi nyata | — |
| 09 | Footer | Navigasi lengkap & legal | — |

Tidak ada 3D di beranda (keputusan 12 Des 2026); 3D hanya di halaman detail dan /pov/.

## 4. Alur booking per pilar

**A. Sewa venue** (permintaan penawaran, bukan bayar langsung)
```
Beranda/Cari → Daftar venue (filter kota, tanggal, tamu, harga, jenis)
→ Detail: galeri · fakta · ketersediaan (kalender) · fasilitas · tur 3D · layout · paket · lokasi · ketentuan
→ Panel: Paket, tanggal, tamu, jenis acara → [Lanjut] → Nama, WA, email, catatan → [Ajukan penawaran]
→ Konfirmasi + kode referensi → venue membalas penawaran → DP setelah tamu setuju
```
Klik tanggal kosong di kalender mengisi tanggal di panel. Tanggal terpesan tidak bisa dipilih.

**B. Meja & VIP**
```
Daftar klub → Detail: (1) tanggal, jam, jumlah tamu → (2) denah: filter jenis meja, status tersedia/terpesan
→ pilih meja → POV 3D dari meja itu → (3) data tamu → konfirmasi (demo) / tahan meja + bayar deposit (live)
```

**C. Tiket acara**
```
Daftar acara (filter tanggal cepat, kategori) → Detail: pilih kategori & jumlah → kursi terbaik dipilih otomatis
→ ganti kursi di peta + POV 3D kursi → Checkout (timer tahan kursi, ringkasan harga) → e-tiket QR (live)
```

Konsisten di ketiga pilar: ringkasan harga sebelum data diisi, langkah bernomor, bar bawah tetap di HP,
label "demo" setiap kali tidak ada transaksi nyata.

## 5. Status fitur (kejujuran)

- Mode demo (situs publik): semua data fiktif; tidak ada pesanan atau pembayaran nyata.
- Mode live (staging, Supabase): akun, pesanan, tahan meja/kursi, QR, scan, dasbor partner & admin berfungsi;
  pembayaran memakai **simulator**, Xendit belum tersambung.
- Kalender ketersediaan venue: pola contoh di mode demo; di mode live disembunyikan dan diganti catatan bahwa
  ketersediaan dikonfirmasi venue (belum ada tabel ketersediaan venue di database).
