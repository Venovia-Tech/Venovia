import { defineConfig } from 'vite';
import { resolve, relative, dirname } from 'node:path';
import { readFileSync } from 'node:fs';

// Halaman situs (multi-page). Setiap halaman = file HTML statis → ramah SEO & GitHub Pages.
const pages = {
  home: 'index.html',
  venue: 'venue/index.html',
  venueDetail: 'venue/detail.html',
  meja: 'meja/index.html',
  mejaDetail: 'meja/detail.html',
  acara: 'acara/index.html',
  acaraDetail: 'acara/detail.html',
  checkout: 'acara/checkout.html',
  pov: 'pov/index.html',
  mitra: 'mitra/index.html',
  tentang: 'tentang/index.html',
  kontak: 'kontak/index.html',
  saya: 'saya/index.html',
  pesanan: 'saya/pesanan.html',
  scan: 'mitra/scan.html',
  masuk: 'masuk/index.html',
  notFound: '404.html',
};

// Plugin kecil: menyisipkan header/footer bersama + menghitung path relatif ke root
// sehingga situs bisa berjalan di subfolder mana pun (mis. /Venovia/ di GitHub Pages).
function partials() {
  const read = (n) => readFileSync(resolve(__dirname, 'partials', n), 'utf8');
  return {
    name: 'venovia-partials',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const file = ctx.filename;
        let root = relative(dirname(file), __dirname).replace(/\\/g, '/');
        root = root ? root + '/' : './';
        // 404.html dilayani dari URL mana pun → pakai path absolut repo
        if (file.endsWith('404.html')) root = '/Venovia/';
        return html
          .replace('<!--@head-->', read('head.html'))
          .replace('<!--@header-->', read('header.html'))
          .replace('<!--@footer-->', read('footer.html'))
          .replace(/\{\{root\}\}/g, root);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [partials()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 2048,
    chunkSizeWarningLimit: 600, // three.js (~134 KB gzip) dimuat malas, hanya saat POV dibuka
    rollupOptions: {
      input: Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, resolve(__dirname, v)])),
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
