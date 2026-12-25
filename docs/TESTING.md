# Laporan pengujian VENOVIA v2

Tanggal: 12 Desember 2026 · Branch: `redesign-v2` · Alat: Playwright (Chromium, WebGL lewat SwiftShader)
Cara mengulang: `cd app && npm run build && npm test` → hasil + screenshot di `app/test-results/`.

## Ringkasan

**38 dari 38 uji lulus** (desktop 1440×900 dan mobile 390×844).

| Kelompok | Uji | Hasil |
|---|---|---|
| Semua 13 halaman terbuka (desktop + mobile) | Tanpa error JavaScript, tanpa file gagal dimuat, ada `<h1>` dan judul, **tidak ada scroll horizontal** | 26/26 lulus |
| Beranda | Pencarian 3 kolom (Mau apa / Di mana / Kapan) → "Meja & VIP" → halaman hasil berisi klub | Lulus |
| Reservasi meja (desktop + mobile) | Pilih meja di denah → ringkasan min. spend muncul → isi form → konfirmasi berlabel **demo, belum dikirim** | 2/2 lulus |
| Validasi form | Data kosong & nomor WA salah ditolak, pesan error tampil | Lulus |
| Tiket (desktop + mobile) | Tambah 2 VIP (kursi terbaik dipilih otomatis) + 1 festival → klik kursi di peta → checkout dengan timer 10 menit → **"Pesanan demo dibuat… belum ada e-ticket sah"** | 2/2 lulus |
| Batas pesanan | Maksimal 8 tiket per pesanan | Lulus |
| Sewa venue | Filter jumlah tamu → detail → form 2 langkah (langkah 1 menolak tanggal kosong, tanggal dipilih lewat kalender) → permintaan penawaran berlabel demo | Lulus |
| Mitra | Tab audiens dari URL (`?aud=eo`) + formulir pendaftaran pilot | Lulus |
| Aktivitas saya | Kosong di awal, terisi setelah mengirim form; parameter `?topik=` terbaca | Lulus |
| POV 3D | 4 adegan (klub, konser, stadion, ballroom) termuat; titik pandang bisa diganti | Lulus |
| Aksesibilitas dasar | Semua gambar punya `alt`, semua input punya label | Lulus |

## Pemeriksaan visual (manual, dari screenshot)

- Desktop dan mobile dicek untuk beranda, detail meja, detail acara, POV, mitra, checkout.
- Diperbaiki saat pengujian: input di bagian gelap tidak terbaca, tata letak denah/POV tetap 2 kolom di HP,
  langkah "Cara kerja" mitra 4 kolom di HP, menu POV tidak terbaca di header, sudut awal POV klub.

### Putaran 2 (perbaikan P0 + P1, 12 Des 2026)

Beranda 13 → 6 bagian, hero baru dengan pencarian 3 kolom, kalender tanggal berbahasa Indonesia, alur meja bertahap (1-2-3),
tiket + peta kursi + 3D dalam satu blok, bar bawah tetap di HP (meja & tiket), form venue 2 langkah,
3D di HP dimuat saat tombol diketuk. Diulang: **38/38 lulus**; screenshot desktop/mobile dicek tanpa error konsol.

## Performa (build produksi)

| Bagian | Ukuran (gzip) |
|---|---|
| CSS seluruh situs | ±18 KB |
| JavaScript halaman (per halaman, tanpa 3D) | ±10–15 KB |
| three.js (hanya dimuat saat pratinjau 3D terlihat) | ±134 KB |
| Foto | WebP 640 px untuk kartu, 1280 px untuk hero; lazy-load |

## Yang belum diuji / batasan

- Belum diuji di Safari iOS dan HP Android fisik (hanya emulasi Chromium). Disarankan cek manual di 1–2 HP sebelum rilis.
- 3D diuji dengan renderer perangkat lunak; di HP lama, frame rate bisa lebih rendah. Jika WebGL tidak tersedia,
  situs menampilkan pesan dan denah 2D tetap bisa dipakai.
- Belum ada uji pembaca layar (screen reader) penuh; dasar ARIA dan navigasi keyboard sudah ada (denah meja bisa Tab + Enter).
- Tidak ada uji backend karena backend belum ada (lihat BACKEND.md).

### Putaran v3 — redesain internasional (21 Des 2026)

Branch `claude/project-thread-7ycj0t` (dari `development`).
- `npm test`: **59/59 lulus** (55 lama + 4 baru: beranda 3 pilar/filter acara/tab cara kerja, menu & target sentuh HP ≥ 40 px, semua tautan internal tanpa 404, kalender ketersediaan venue mengisi formulir).
- `npm run test:live`: **20/20 lulus** (akun, pesanan, tahan meja/kursi, bayar simulasi, QR, scan, dasbor partner, admin).
- Tidak ada scroll horizontal di 375, 390, 768, 1024, 1440 px pada 12 halaman utama.
- `SHOTS=1 node scripts/test-live.mjs` menyimpan screenshot dasbor partner & admin mode live.

### Putaran v4 — redesain sinematik (24 Des 2026)

Branch `claude/project-thread-601yz1` (dari `development`).
- `npm test`: **68/68 lulus**. Baru: isi hero tidak bertumpuk di layar pendek (5 ukuran layar), klub pilihan dan lengkung kursi di beranda, foto hero, menu Discover, penunjuk langkah, gerak dikurangi, tombol Back menjaga filter, tablet 768/1024 px tanpa pelebaran, semua tautan kategori beranda ada hasilnya.
- Bisa dijalankan paralel: `SHARD=1/4 npm test` … `SHARD=4/4 npm test`; satu uji saja: `ONLY="Hero" npm test`.
- `npm run test:live`: **20/20 lulus**.
- Belum diuji di Safari dan HP fisik.
