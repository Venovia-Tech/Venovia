// Menyalin hasil build (app/dist) ke root repository, supaya GitHub Pages
// (branch main, folder /) langsung menayangkan versi baru setelah di-merge.
// Hanya file yang tercatat di .published.json (hasil publish sebelumnya) yang dibersihkan;
// file lain di root (app/, legacy/, README, docs/) tidak disentuh.
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');
const root = resolve(here, '..', '..');
const manifestPath = join(root, '.published.json');
const PROTECTED = new Set(['app', 'legacy', 'docs', 'supabase', '.git', '.github', 'README.md', '.gitignore', '.published.json']);

if (!existsSync(join(dist, 'index.html'))) { console.error('dist/ belum ada. Jalankan "vite build" dulu.'); process.exit(1); }

// 1) Bersihkan file hasil publish sebelumnya (hanya yang tercatat)
if (existsSync(manifestPath)) {
  const old = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const f of old.files || []) {
    if (PROTECTED.has(f.split('/')[0]) || f.includes('..')) continue;
    const p = join(root, f);
    if (existsSync(p) && statSync(p).isFile()) rmSync(p);
  }
}

// 2) 404.html dilayani GitHub Pages dari URL mana pun → aset harus pakai path absolut /Venovia/
const p404 = join(dist, '404.html');
if (existsSync(p404)) {
  writeFileSync(p404, readFileSync(p404, 'utf8').replace(/(src|href)="\.\//g, '$1="/Venovia/'));
}

// 3) Salin dist → root, catat daftar file
const files = [];
const walk = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(relative(dist, p).replace(/\\/g, '/')); });
walk(dist);
for (const f of files) {
  if (PROTECTED.has(f.split('/')[0])) { console.error(`Lewati (nama dilindungi): ${f}`); continue; }
  cpSync(join(dist, f), join(root, f));
}
writeFileSync(join(root, '.nojekyll'), '');
files.push('.nojekyll');
writeFileSync(manifestPath, JSON.stringify({ note: 'Dibuat otomatis oleh app/scripts/publish-to-root.mjs', builtAt: new Date().toISOString(), files: files.sort() }, null, 1));
console.log(`Publish selesai: ${files.length} file disalin ke root repository.`);
