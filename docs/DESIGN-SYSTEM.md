# VENOVIA Design System v3.1 — "Midnight Electric"

Sumber kode: `app/src/styles/main.css` (satu file, satu tema gelap). v3.1 = desain v3 yang disempurnakan: lebih ringkas, klub menonjol. Versi putih (v5 "Langit") tersimpan di riwayat git, commit `1e3cc90`. Komponen hanya memakai token `var(--…)`.
Metode: skill UI UX Pro Max (database gaya, UX, tipografi) dipakai sebagai acuan; palet mengikuti brief brand.

## Warna

| Token | Nilai | Pakai untuk |
|---|---|---|
| `--c-black` / `--bg` | #05070B | Latar halaman |
| `--c-midnight` / `--bg-soft` | #080D19 | Bagian bergantian, footer, modal |
| `--surface` · `--surface-2` · `--surface-3` | #0C1322 · #111A2E · #17223B | Kartu, panel, hover |
| `--c-blue` | #3978F6 | Biru brand: logo, hover tombol |
| `--blue` | #2E6AE6 | Tombol utama, status terpilih (teks putih lolos kontras AA) |
| `--c-blue-soft` / `--accent` | #83AFFF | Tautan, eyebrow, aksen POV 3D |
| `--text` · `--text-2` · `--muted` | #F3F6FB · #C5CDDB · #929BAA | Teks utama · isi · sekunder |
| `--line` · `--line-strong` | biru 10% · 20% | Garis & border |
| `--ok` · `--warn` · `--bad` · `--vip` | #3ECF8E · #F2B84B · #F2777A · #D4B26A | Status & kategori VIP |

Kontras teks di atas #05070B: utama ≈19:1, isi ≈12:1, sekunder ≈7:1 (lolos WCAG AA).

## Tipografi

- Judul: **Plus Jakarta Sans** 700–800, letter-spacing −0.025em. Isi: **Inter** 400–600.
- Skala: 12 · 14 · 16 · 18 · 20 · 24 · 24–32 · 27–38 · 37–62 px (`--fs-xs` … `--fs-5xl`, responsif dengan `clamp`).
- Eyebrow: 12 px, huruf kapital, spasi 0.16em, warna `--accent`.

## Jarak, sudut, bayangan, gerak

- Jarak kelipatan 4: `--s-1` 4 … `--s-10` 128 px. Bagian: 72 px (desktop; `.flush` tanpa jarak atas) · 60 (tablet) · 56 (HP).
- Sudut: 8 · 12 · 16 · 24 · 32 px · pill.
- Bayangan halus gelap (`--shadow-sm/--shadow/--shadow-lg`), fokus `--ring` biru. Tanpa glow neon.
- Gerak: 150 ms (warna), 250 ms (umum), 600 ms (zoom foto). `prefers-reduced-motion` dihormati.
- Foto: warna asli; gradasi gelap hanya di sisi teks.
- Antarhalaman: foto kartu berubah menjadi foto kepala halaman detail (View Transitions; browser lama pindah biasa). Gulir halus: Lenis (`core/motion.js`).

## Breakpoint

HP ≤ 640 px · Tablet ≤ 960 px (menu jadi panel, tab bar bawah, bar booking tetap) · Laptop ≤ 1100 px · Desktop > 1100 px. Kontainer maksimum 1280 px.

## Komponen

| Komponen | Kelas | Catatan |
|---|---|---|
| Tombol | `.btn` + `.btn-primary` / `.btn-ghost` / `.btn-dark` / `.btn-white` · ukuran `.btn-sm` 40 px, default 48 px, `.btn-lg` 56 px | Target sentuh ≥ 40 px |
| Chip / filter | `.chip` (`aria-pressed`), `.seg` (tab pil) | Aktif = biru penuh |
| Lencana | `.badge` + `.light` `.pov` `.demo` `.ok` `.bad` `.vip` | `.demo` wajib untuk data contoh |
| Navigasi | `.site-header`, `.main-nav`, `.mobile-nav`, `.tabbar` | Header transparan di atas hero beranda |
| Kartu listing | `.card` > `.media` + `.body` (`.title` `.meta` `.specs` `.price`), `.date-tile` | Venue: kapasitas + harga + satuan |
| Panel klub | `.strip` > `.cut` | Miring 8° searah huruf V di logo; HP = panel mendatar tanpa miring |
| Alur pesan | `.flow` | Langkah di halaman meja & acara |
| Acara editorial | `.ed-main`, `.ed-item` | Beranda |
| Formulir | `.field` `.input` `.err` `.check` `.stepper` `.form-grid` | Label selalu terlihat, error di dekat isian |
| Pencarian | `.search-card` > `.search-fields` > `.sf` | 3 kolom + tombol |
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
