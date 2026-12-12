# Cara merilis VENOVIA v2 ke situs live

Situs live (`https://venovia-tech.github.io/Venovia/`) ditayangkan GitHub Pages dari **branch `main`, folder root**.
Versi baru ada di branch **`redesign-v2`**. Selama branch ini belum di-merge, situs live **tidak berubah**.

## Sebelum rilis (cek sekali)

1. Buka pratinjau dan coba semua halaman (lihat link pratinjau dari tim).
2. Isi kontak resmi di `app/src/js/config.js` (`whatsapp`, `email`), lalu `cd app && npm run build`, commit, push ke `redesign-v2`.
3. Pastikan di GitHub: **Settings → Pages → Source = Deploy from a branch, Branch = `main`, folder `/ (root)`**. Tidak perlu diubah jika memang sudah begitu.

## Rilis (setelah disetujui pemilik)

Cara termudah lewat web GitHub:

1. Buka `https://github.com/Venovia-Tech/Venovia/compare/main...redesign-v2`.
2. Klik **Create pull request**, beri judul "Rilis VENOVIA v2", lalu **Merge pull request**.
3. Tunggu 1–3 menit sampai tab **Actions** menunjukkan "pages build and deployment" selesai (centang hijau).
4. Buka `https://venovia-tech.github.io/Venovia/` (tekan Ctrl+F5 / tarik untuk refresh di HP).

Situs lama tetap bisa dibuka di `https://venovia-tech.github.io/Venovia/legacy/`.

## Membatalkan rilis (rollback)

Di halaman pull request yang sudah di-merge, klik **Revert**, lalu merge pull request revert tersebut.
Situs kembali ke versi sebelumnya dalam beberapa menit.

## Memperbarui situs setelah rilis

1. Ubah kode di `app/`.
2. `cd app && npm run build && npm test`.
3. Commit semua perubahan (termasuk file hasil build di root) dan push.
