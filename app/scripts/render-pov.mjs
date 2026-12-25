// Membuat ulang gambar promo POV 3D di beranda (public/img/pov/*.webp) dari mesin 3D asli.
// Jalankan setelah `npx vite build`: node scripts/render-pov.mjs   (butuh Python + Pillow untuk WebP)
import { chromium } from 'playwright';
import { preview } from 'vite';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await preview({ root: app, preview: { port: 4319, strictPort: true }, build: { outDir: 'dist' }, logLevel: 'silent' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all(['V1', 'R2', 'B2'].map(async (id) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, reducedMotion: 'reduce' });
  await page.goto(`http://localhost:4319/meja/detail.html?id=obsidian-club&table=${id}`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '[data-pov]{position:fixed!important;inset:0!important;z-index:9999;border:0!important;border-radius:0!important}.pov-hud,.pov-foot,.site-header,.flow{display:none!important}' });
  await page.locator('[data-pov] canvas').waitFor();
  await page.waitForTimeout(2500);
  const png = resolve(tmpdir(), `pov-${id}.png`);
  await page.screenshot({ path: png });
  execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],quality=80,method=5)', png, resolve(app, 'public/img/pov', `${id}.webp`)]);
  await page.close();
}));
await browser.close();
await new Promise((r) => server.httpServer.close(r));
