# VENOVIA Design System v4 — "Cinematic Midnight"

Sumber kode: `app/src/styles/main.css` (token + komponen dasar) lalu `app/src/styles/cinema.css` (header, hero, beranda, gerak). Satu tema gelap. Komponen hanya memakai token `var(--…)`.

## Warna

| Token | Nilai | Pakai untuk |
|---|---|---|
| `--c-black` / `--bg` | #080D18 Midnight Black | Latar halaman |
| `--c-midnight` / `--bg-soft` | #0B1730 Deep Navy | Bagian bergantian, panel menu, footer |
| `--c-blue` | #168BFF Sky Blue | Status terpilih, langkah aktif (teks di atasnya gelap: `--on-blue`) |
| `--accent` | #36A3FF Electric Blue | Tautan, aksen 3D |
| `--c-white` | #F7FAFF Pure White | Teks utama, bar pencarian |
| `--c-red` | #F32332 Signal Red | **Hanya** aksi penting: Book Now, Reserve, Explore, Get Tickets, Confirm, Cari |

- Merah tidak dipakai untuk dekorasi. Dasbor mitra/admin memakai tombol utama biru agar merah tetap berarti "pesan".
- Putih di atas #F32332 ≈ 4,1:1: teks tombol selalu tebal dan ≥ 15 px. Jangan pakai merah untuk teks kecil.
- Gradasi hanya sebagai peneduh foto (`--scrim-edge`, `--scrim-left`), tanpa neon/glow.

## Tipografi

Judul **Sora** 600–700 (rapat, −0.035em; judul merek kapital). Isi **Inter** 400–600. Logo besar "VENOVIA" adalah SVG (`.wordmark`), bukan font.
Judul merek, menu, dan tombol utama berbahasa Inggris (`data-no-i18n`); isi berbahasa Indonesia dengan tombol EN.

## Gerak

| Lapisan | Alat | Dipakai untuk |
|---|---|---|
| Hover, hero, formulir, umpan balik | CSS | Selalu dimuat |
| Pindah halaman | View Transitions bawaan browser (diaktifkan di `partials/head.html`) | Foto kartu menjadi foto hero; browser lama pindah biasa |
| Muncul saat gulir | IntersectionObserver (`core/motion.js`) | Semua halaman |
| Gulir halus | Lenis | Hanya desktop dengan mouse |
| Adegan gulir | GSAP + ScrollTrigger (`pages/home-scenes.js`) | Hanya beranda, dimuat setelah halaman siap |
| POV | three.js | Hanya halaman POV & detail |

- Framer Motion dan Lottie sengaja tidak dipakai: situs ini bukan React dan fungsinya sudah tercakup di atas.
- Hanya `transform`, `opacity`, dan `clip-path` yang dianimasikan. Durasi 150–400 ms (umpan balik), 0,9–1,2 dtk (muncul).
- `prefers-reduced-motion`: semua konten langsung tampil, Lenis/GSAP/transisi tidak dijalankan.
- Animasi tidak boleh menunda klik, tombol Back, atau pengiriman formulir.

## Jarak, sudut, foto

- Jarak kelipatan 4: `--s-1` 4 … `--s-10` 128 px.
- Foto hero di `public/img/hero/` punya 4 ukuran: `-2400`, `-1280`, `-m` (HP potret), `-t` (kecil). Sumber: `docs/FOTO-LISENSI.md`.

## Breakpoint

HP ≤ 640 px · Tablet ≤ 960 px (menu jadi panel, tab bar bawah, bar booking tetap) · Laptop ≤ 1100 px · Desktop > 1100 px. Kontainer maksimum 1280 px.

## Komponen

| Komponen | Kelas | Catatan |
|---|---|---|
| Tombol | `.btn` + `.btn-primary` / `.btn-ghost` / `.btn-dark` / `.btn-white` · ukuran `.btn-sm` 40 px, default 48 px, `.btn-lg` 56 px | Target sentuh ≥ 40 px |
| Chip / filter | `.chip` (`aria-pressed`), `.seg` (tab pil) | Aktif = biru penuh |
| Lencana | `.badge` + `.light` `.pov` `.demo` `.ok` `.bad` `.vip` | `.demo` wajib untuk data contoh |
| Navigasi | `.site-header`, `.main-nav`, `.mobile-nav`, `.tabbar` | Header transparan di atas hero; panel Discover `.disc` |
| Kartu listing | `.card` > `.media` + `.body` (`.title` `.meta` `.specs` `.price`), `.date-tile` | Venue: kapasitas + harga + satuan |
| Hero sinematik | `.cine` `.cine-slide` `.thumbs` `.page-hero` | `components/hero.js` |
| Pilar beranda | `.pillar` | Menempel saat digulir |
| Langkah pemesanan | `.flow` | `components/flow.js`; hanya menampilkan status |
| Acara editorial | `.ed-main`, `.ed-item` | Beranda |
| Formulir | `.field` `.input` `.err` `.check` `.stepper` `.form-grid` | Label selalu terlihat, error di dekat isian |
| Pencarian | `.find` > `.sf` | Bar terang + tombol merah |
| Panel booking | `.booking-card`, `.sum-row`, `.trust-list`, `.steps-mini`, `.sticky-cta` (HP) | Sama di 3 pilar |
| Kalender | `.dp-*` (pemilih tanggal), `.avail-*` (ketersediaan) | Bahasa Indonesia, Senin di awal |
| Denah & kursi | `.plan-wrap` `.plan-svg` `.tbl` `.seat` `.legend` | Warna kategori di data |
| POV 3D | `.pov-viewport` `.pov-hud` `.pov-tag` `.pov-pick` | Selalu berlabel "ilustrasi" |
| Modal & toast | `.modal .sheet`, `.toast`, `.lightbox` | Esc menutup, fokus dikembalikan |
| Dasbor | `.kpis .kpi`, `.dtable`, `.dform`, `.dash-head` | Partner & admin |
| Pemberitahuan | `.notice` + `.info` `.ok` `.warn` | |

## Aturan

1. Jangan menulis hex di komponen; tambahkan token bila perlu warna baru.
2. Satu tombol utama per layar/panel.
3. Data contoh selalu diberi label demo; jangan klaim pembayaran berfungsi bila belum.
4. Ikon: SVG garis buatan sendiri di `core/icons.js`, bukan emoji.

## Bentuk khas (bukan hiasan umum)

Semua bentuk diturunkan dari logo atau dari produk. Jangan menambah gumpalan warna, bola kaca, titik acak, atau garis cahaya.

| Bentuk | Asal | Dipakai di |
|---|---|---|
| Lengkung kursi (`components/seat-bowl.js`) | Denah kursi dan garis pandang | Pernyataan pembuka beranda. Berpindah 3 kali lalu diam; mengikuti kursor |
| Jendela huruf O (`.portal`) | Huruf O pada VENOVIA | Pilar pertama beranda |
| Potongan miring | Kemiringan huruf V | Pergantian pilar, foto partner, foto kartu saat muncul, foto hero halaman dalam |
| Sobekan tiket | Tiket fisik | Kartu acara utama |

Aturan: paling banyak 1–2 gerak utama per layar, tanpa animasi hiasan yang berulang terus, dan versi diam yang tetap terbaca untuk `prefers-reduced-motion`.
