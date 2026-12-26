# VENOVIA v2 — platform booking visual

Sewa venue, reservasi meja & VIP, dan tiket acara, dengan denah interaktif dan pratinjau POV 3D
("lihat dari meja atau kursimu sebelum memesan").

> **Status: versi demo pratinjau (branch `redesign-v2`).** Semua venue, klub, acara, dan harga adalah contoh fiktif.
> Tidak ada pemesanan, pembayaran, atau tiket nyata. Lihat [docs/BACKEND.md](docs/BACKEND.md) untuk yang masih dibutuhkan.

## Struktur repository

| Folder / file | Isi |
|---|---|
| `app/` | **Kode sumber** situs baru (Vite + JavaScript + three.js). Edit di sini. |
| `index.html`, `assets/`, `img/`, `venue/`, `meja/`, `acara/`, `pov/`, `mitra/`, `tentang/`, `kontak/`, `saya/`, `404.html` | **Hasil build** yang ditayangkan GitHub Pages. Dibuat otomatis oleh `npm run build`, jangan diedit manual. |
| `legacy/` | Situs lama (versi sebelum redesign), disimpan utuh. Setelah rilis bisa dibuka di `/Venovia/legacy/`. |
| `docs/` | Laporan uji, cara rilis, dan daftar integrasi backend. |

## Menjalankan di komputer

```bash
cd app
npm install
npm run dev        # buka http://localhost:5173
npm run build      # build + salin hasil ke root repo (untuk GitHub Pages)
npm test           # uji perjalanan pengguna (Playwright), setelah build
```

Butuh Node.js 18 atau lebih baru. Untuk `npm test`, jalankan sekali `npx playwright install chromium`.

## Halaman

- Beranda (15 bagian) · Sewa Venue (daftar + detail + permintaan penawaran)
- Meja & VIP (daftar + denah meja + POV 3D + reservasi)
- Acara & Tiket (daftar + peta kursi + "lihat dari kursi" + checkout)
- POV 3D (klub, konser, stadion, ballroom) · Untuk Mitra · Tentang (status & kredit foto) · Kontak · Aktivitas saya · 404

## Pengaturan

Kontak resmi (WhatsApp, email) dan `waitlistUrl` (tautan formulir daftar akses awal, mis. Google Form; kosong = form demo di beranda) diisi di `app/src/js/config.js`. Jangan pernah menaruh kunci rahasia (secret key) di frontend.

## Dokumen

- [docs/AI-WHATSAPP.md](docs/AI-WHATSAPP.md) — AI WhatsApp: kredensial, Meta, deployment
- [docs/TESTING.md](docs/TESTING.md) — laporan pengujian
- [docs/DEPLOY.md](docs/DEPLOY.md) — cara merilis ke situs live (setelah disetujui)
- [docs/BACKEND.md](docs/BACKEND.md) — integrasi backend yang masih diperlukan
