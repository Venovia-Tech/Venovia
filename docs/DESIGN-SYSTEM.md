# VENOVIA Design System v5 — "Langit"

Sumber kode: `app/src/styles/main.css` (token + komponen dasar) lalu `app/src/styles/cinema.css` (header, hero, beranda, gerak). Satu tema terang: putih, biru langit, merah (permintaan 25 Des 2026). Komponen hanya memakai token `var(--…)`.

## Warna

| Token | Nilai | Pakai untuk |
|---|---|---|
| `--c-white` / `--bg` | #FFFFFF | Latar halaman, kartu, panel |
| `--c-sky-soft` / `--bg-soft` | #EAF6FF | Latar hero, bagian bergantian, isian info |
| `--c-sky` | #BFE4FF Biru langit | Footer, kartu partner, status terpilih |
| `--c-ink` / `--text` | #0B3A6B Biru tua | Semua teks di atas putih dan biru langit |
| `--c-blue` / `--accent` | #0A66B8 | Tautan |
| `--c-red` | #E51C2C | Tombol utama, ikon, bentuk miring, meja/kursi terpilih |

- Tidak ada hitam atau navy gelap sebagai warna antarmuka. Bayangan di atas foto memakai biru `rgba(12, 74, 130, …)`.
- Teks putih hanya di atas foto berbayang biru atau tombol merah. Jangan menulis teks biru muda/putih di atas putih.
- Kontras teks minimal 4,5:1. Di atas `--c-sky`, `--muted` diganti `--text-2`.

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
| POV | three.js | Hanya halaman POV & detail |

- Framer Motion dan Lottie sengaja tidak dipakai: situs ini bukan React dan fungsinya sudah tercakup di atas.
- Hanya `transform`/`translate`, `opacity`, dan `clip-path` yang dianimasikan. Durasi 150–400 ms (umpan balik), 0,9–1,2 dtk (muncul).
- `prefers-reduced-motion`: semua konten langsung tampil, Lenis/transisi tidak dijalankan.
- Animasi tidak boleh menunda klik, tombol Back, atau pengiriman formulir.

## Jarak, sudut, foto

- Sudut membulat: `--r-sm` 14, `--r` 22, `--r-lg` 28, `--r-xl` 36 px; tombol dan chip berbentuk pil.
- Jarak kelipatan 4: `--s-1` 4 … `--s-10` 128 px.
- Foto hero di `public/img/hero/` punya 4 ukuran: `-2400`, `-1280`, `-m` (HP potret), `-t` (kecil). Sumber: `docs/FOTO-LISENSI.md`.

## Breakpoint

HP ≤ 640 px · Tablet ≤ 960 px (menu jadi panel, tab bar bawah, bar booking tetap) · Laptop ≤ 1100 px · Desktop > 1100 px. Kontainer maksimum 1280 px.

## Komponen

| Komponen | Kelas | Catatan |
|---|---|---|
| Tombol | `.btn` + `.btn-primary` / `.btn-ghost` / `.btn-dark` / `.btn-white` · ukuran `.btn-sm` 40 px, default 48 px, `.btn-lg` 56 px | Target sentuh ≥ 40 px |
| Chip / filter | `.chip` (`aria-pressed`), `.seg` (tab pil) | Aktif = biru langit |
| Lencana | `.badge` + `.light` `.pov` `.demo` `.ok` `.bad` `.vip` | `.demo` wajib untuk data contoh |
| Navigasi | `.site-header`, `.main-nav`, `.mobile-nav`, `.tabbar` | Header transparan di atas hero; panel Discover `.disc` |
| Kartu listing | `.card` > `.media` + `.body` (`.title` `.meta` `.specs` `.price`), `.date-tile` | Venue: kapasitas + harga + satuan |
| Hero sinematik | `.cine` `.cine-slide` `.bars` `.page-hero` | `components/hero.js`; tinggi mengikuti isi, `.cine > .container` tidak boleh dimampatkan (Safari) |
| Klub pilihan | `.strip` > `.cut` | Beranda; `object-position` per foto di `pages/home.js` |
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
| Lengkung kursi (`components/seat-bowl.js`) | Denah kursi dan garis pandang | Ajakan POV 3D di beranda. Berpindah 3 kali lalu diam; mengikuti kursor |
| Jajar genjang membulat (`skewX(-8deg)` + sudut besar) | Kemiringan huruf V | Foto hero + garis merah (`.cine-bg`, `.cine::before`), klub pilihan (`.cut`) |
| Sobekan tiket | Tiket fisik | Kartu acara utama |

Sederhana lebih dulu: judul halaman paling besar ±50 px, satu bentuk khas per bagian, dan satu pilihan tidak muncul dua kali di layar yang sama (kategori hanya di bar filter, bukan juga di hero).

Aturan: paling banyak 1–2 gerak utama per layar, tanpa animasi hiasan yang berulang terus, dan versi diam yang tetap terbaca untuk `prefers-reduced-motion`.
