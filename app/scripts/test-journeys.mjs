// Uji perjalanan pengguna (end-to-end) dengan Playwright pada hasil build (dist/).
// Jalankan: npm run build:site && npm test   (atau: npx vite build && node scripts/test-journeys.mjs)
// Hasil: ringkasan di terminal + screenshot di test-results/.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '..');
const out = resolve(appDir, 'test-results');
mkdirSync(out, { recursive: true });

const server = await preview({ root: appDir, preview: { port: 4317, strictPort: true }, build: { outDir: 'dist' }, logLevel: 'silent' });
const BASE = 'http://localhost:4317/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const results = [];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };

async function withPage(vp, fn) {
  const ctx = await browser.newContext({ viewport: { width: VIEWPORTS[vp].width, height: VIEWPORTS[vp].height }, isMobile: VIEWPORTS[vp].isMobile, hasTouch: VIEWPORTS[vp].hasTouch, deviceScaleFactor: VIEWPORTS[vp].deviceScaleFactor || 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/.test(m.text())) errors.push(m.text()); });
  page.on('requestfailed', (r) => { if (r.url().startsWith(BASE)) errors.push(`request gagal: ${r.url()}`); });
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400 && !r.url().includes('/tidak-ada')) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  try { await fn(page); } finally { await ctx.close(); }
  return errors;
}

async function test(name, vp, fn) {
  const t0 = Date.now();
  let err = null, errors = [];
  try { errors = await withPage(vp, fn); } catch (e) { err = e.message.split('\n')[0]; }
  const ok = !err && !errors.length;
  results.push({ name, vp, ok, ms: Date.now() - t0, detail: err || errors.join(' | ') });
  console.log(`${ok ? 'LULUS' : 'GAGAL'}  [${vp}] ${name}${ok ? '' : '  → ' + (err || errors.join(' | '))}`);
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const shot = (page, n) => page.screenshot({ path: resolve(out, n + '.png') });

const PAGES = ['', 'venue/', 'venue/detail.html?id=aurelia-grand-ballroom', 'meja/', 'meja/detail.html?id=obsidian-club', 'acara/', 'acara/detail.html?id=neon-tide-tour', 'acara/checkout.html', 'pov/', 'mitra/', 'tentang/', 'kontak/', 'saya/', 'masuk/', 'saya/pesanan.html', 'mitra/scan.html', 'mitra/dashboard.html', 'admin/', 'syarat/', 'privasi/', 'saya/bayar-simulasi.html'];

for (const vp of ['desktop', 'mobile']) {
  // 1) Semua halaman terbuka tanpa error, punya <h1> dan judul
  for (const p of PAGES) {
    await test(`Halaman /${p || '(beranda)'} terbuka tanpa error`, vp, async (page) => {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      expect(await page.locator('h1').count() >= 1, 'tidak ada <h1>');
      expect((await page.title()).includes('VENOVIA'), 'judul tidak memuat VENOVIA');
      expect(await page.locator('link[rel="stylesheet"]').count() >= 1, 'CSS tidak dimuat (skrip halaman lupa import core/ui.js)');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow <= 1, `halaman melebar ${overflow}px (scroll horizontal)`);
      await page.waitForTimeout(400);
      await shot(page, `${vp}-${(p || 'home').replace(/[/?=.]+/g, '-')}`);
    });
  }
}

// 2) Beranda → cari meja → daftar klub
await test('Beranda: cari Meja & VIP → hasil pencarian', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.selectOption('#s-what', 'meja');
  await page.click('[data-search] button[type=submit]');
  await page.waitForURL(/meja\//);
  expect(await page.locator('[data-results] .card').count() > 0, 'tidak ada klub di hasil');
});

await test('Beranda: tanpa 3D, semua kartu menuju halaman detail', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  expect(await page.locator('canvas, [data-pov], .pov-viewport').count() === 0, 'ada viewer 3D di beranda');
  const hrefs = await page.locator('[data-venues] a.card, [data-clubs] a.card, [data-events] a.card').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length === 12, `jumlah kartu ${hrefs.length}`);
  expect(hrefs.every((h) => /(venue|meja|acara)\/detail\.html\?id=/.test(h)), 'ada kartu tanpa tautan detail');
  const cats = await page.locator('[data-cats] a').count();
  expect(cats === 10, `kategori ${cats}`);
  await page.locator('[data-clubs] a.card').first().click();
  await page.waitForURL(/meja\/detail/);
  expect(await page.locator('[data-plan] .tbl').count() > 0, 'denah klub tidak muncul di detail');
});

// 3) Reservasi meja (demo) end-to-end
for (const vp of ['desktop', 'mobile']) {
  await test('Meja: pilih meja di denah → isi form → konfirmasi DEMO', vp, async (page) => {
    await page.goto(BASE + 'meja/detail.html?id=obsidian-club&guests=2', { waitUntil: 'networkidle' });
    const t = page.locator('.tbl:not(.booked):not(.dim)').first();
    await t.click();
    await page.waitForTimeout(300);
    expect(await page.locator('.tbl.sel').count() === 1, 'meja tidak terpilih');
    expect((await page.locator('[data-summary]').innerText()).includes('Min. spend'), 'ringkasan tidak muncul');
    await page.fill('#r-name', 'Uji Coba');
    await page.fill('#r-wa', '081234567890');
    await page.fill('#r-email', 'uji@example.com');
    await page.check('[data-res] input[name=agree]');
    await page.click('[data-submit]');
    const m = page.locator('.modal');
    await m.waitFor();
    const txt = await m.innerText();
    expect(/demo/i.test(txt) && /belum/i.test(txt), 'modal tidak menyebut demo/belum terkirim');
    await shot(page, `${vp}-flow-meja-konfirmasi`);
  });
}

await test('Meja: validasi form menolak data kosong & nomor salah', 'desktop', async (page) => {
  await page.goto(BASE + 'meja/detail.html?id=velvet-room&table=V1', { waitUntil: 'networkidle' });
  await page.locator('.tbl:not(.booked)').first().click();
  await page.fill('#r-wa', '12345');
  await page.click('[data-submit]');
  expect(await page.locator('.modal').count() === 0, 'form tetap terkirim walau tidak valid');
  expect((await page.locator('.err').allInnerTexts()).some((x) => x.trim()), 'pesan error tidak tampil');
});

// 4) Tiket: pilih kursi → checkout → pesanan demo
for (const vp of ['desktop', 'mobile']) {
  await test('Tiket: pilih kursi → checkout → pesanan DEMO (tanpa bayar)', vp, async (page) => {
    await page.goto(BASE + 'acara/detail.html?id=neon-tide-tour', { waitUntil: 'networkidle' });
    await page.click('.tcat[data-k="vip"] [data-plus]');
    await page.click('.tcat[data-k="vip"] [data-plus]');
    await page.click('.tcat[data-k="festival"] [data-plus]');
    expect(await page.locator('.seat.sel').count() === 2, 'kursi terbaik tidak terpilih otomatis');
    const free = page.locator('.seat:not(.sold):not(.sel)[data-cat="cat2"]').first();
    await free.click({ force: true });
    expect(await page.locator('.seat.sel').count() === 3, 'klik kursi di peta tidak menambah pilihan');
    await page.click('[data-checkout]');
    await page.waitForURL(/checkout/);
    expect((await page.locator('.booking-card').innerText()).includes('4×') === false, 'jumlah tiket salah');
    expect(await page.locator('[data-timer]').isVisible(), 'timer penahanan tidak tampil');
    await page.fill('#c-name', 'Uji Coba');
    await page.fill('#c-email', 'uji@example.com');
    await page.fill('#c-wa', '+6281234567890');
    await page.check('[data-form] input[name=agree]');
    await page.click('[data-form] button[type=submit]');
    const txt = await page.locator('[data-body]').innerText();
    expect(txt.includes('Pesanan demo dibuat') && /belum ada e-ticket sah/i.test(txt), 'konfirmasi tidak jujur soal demo');
    await shot(page, `${vp}-flow-tiket-selesai`);
  });
}

await test('Tiket: batas 8 tiket per pesanan', 'desktop', async (page) => {
  await page.goto(BASE + 'acara/detail.html?id=garuda-derby', { waitUntil: 'networkidle' });
  for (let i = 0; i < 10; i++) { const b = page.locator('.tcat[data-k="cat2"] [data-plus]'); if (await b.isDisabled()) break; await b.click(); }
  expect((await page.locator('.tcat[data-k="cat2"] output').innerText()) === '8', 'batas 8 tiket tidak berlaku');
});

// 5) Venue: permintaan penawaran demo
await test('Venue: filter tamu → detail → permintaan penawaran DEMO', 'desktop', async (page) => {
  await page.goto(BASE + 'venue/?guests=1000', { waitUntil: 'networkidle' });
  const n = await page.locator('[data-results] .card').count();
  expect(n > 0 && n < 12, `filter tamu tidak bekerja (${n})`);
  await page.locator('[data-results] .card').first().click();
  await page.waitForURL(/detail/);
  const form = page.locator('form[data-inquiry]');
  await form.locator('input[name=guests]').fill('300');
  // langkah 1 tanpa tanggal → harus tertahan
  await form.locator('[data-next]').click();
  expect(await form.locator('[data-step="2"]').isHidden(), 'langkah 2 terbuka padahal tanggal kosong');
  // pilih tanggal lewat kalender (tombol .dp-btn → hari terakhir bulan berikutnya)
  await form.locator('.dp-btn').click();
  await page.locator('.dp-pop [data-nav="next"], .dp-pop button[aria-label*="berikut" i]').first().click();
  await page.locator('.dp-pop .dp-grid button:not(:disabled)').last().click();
  expect(/\d/.test(await form.locator('.dp-btn').innerText()), 'tanggal tidak tampil di tombol');
  await form.locator('[data-next]').click();
  expect(await form.locator('[data-step="2"]').isVisible(), 'langkah 2 tidak terbuka');
  await form.locator('input[name=name]').fill('Uji Coba');
  await form.locator('input[name=whatsapp]').fill('081234567890');
  await form.locator('input[name=email]').fill('uji@example.com');
  const agree = form.locator('input[name=agree]'); if (await agree.count()) await agree.check();
  await form.locator('button[type=submit]').click();
  await page.locator('.modal').waitFor();
  expect(/demo/i.test(await page.locator('.modal').innerText()), 'modal tidak berlabel demo');
});

// 6) Mitra & kontak
await test('Mitra: tab audiens + pendaftaran pilot DEMO', 'desktop', async (page) => {
  await page.goto(BASE + 'mitra/?aud=eo', { waitUntil: 'networkidle' });
  expect((await page.locator('[data-dash]').innerText()).includes('Tiket terjual'), 'tab EO tidak aktif dari URL');
  await page.fill('#p-biz', 'Klub Uji'); await page.fill('#p-city', 'Jakarta'); await page.fill('#p-name', 'Uji');
  await page.fill('#p-wa', '081234567890'); await page.fill('#p-email', 'uji@example.com');
  await page.check('[data-form] input[name=agree]');
  await page.click('[data-form] button[type=submit]');
  await page.locator('.modal').waitFor();
});

// 7) Aktivitas saya menampilkan riwayat dari perjalanan sebelumnya (konteks baru → kosong, lalu isi)
await test('Aktivitas saya: kosong lalu terisi setelah reservasi', 'desktop', async (page) => {
  await page.goto(BASE + 'saya/', { waitUntil: 'networkidle' });
  expect((await page.locator('[data-acts]').innerText()).includes('Belum ada aktivitas'), 'status kosong tidak tampil');
  await page.goto(BASE + 'kontak/?topik=mitra', { waitUntil: 'networkidle' });
  expect((await page.inputValue('#k-topic')) === 'mitra', 'parameter ?topik tidak terbaca');
  await page.fill('#k-name', 'Uji'); await page.fill('#k-email', 'uji@example.com'); await page.fill('#k-msg', 'Halo');
  await page.click('[data-form] button[type=submit]');
  await page.locator('.modal').waitFor();
  await page.goto(BASE + 'saya/', { waitUntil: 'networkidle' });
  expect(await page.locator('[data-acts] .card-panel').count() === 1, 'aktivitas tidak tersimpan');
});

// 8) POV 3D: semua adegan termuat & ganti sudut pandang
await test('POV 3D: 4 adegan termuat dan titik pandang bisa diganti', 'desktop', async (page) => {
  await page.goto(BASE + 'pov/', { waitUntil: 'networkidle' });
  for (const s of ['klub', 'konser', 'stadion', 'ballroom']) {
    await page.click(`[data-s="${s}"]`);
    await page.locator('[data-views] [data-v="1"]').waitFor({ timeout: 15000 });
    await page.click('[data-views] [data-v="1"]');
    await page.waitForTimeout(1300);
    expect(await page.locator('[data-pov] canvas').count() === 1, `kanvas 3D ${s} tidak ada`);
    await shot(page, `desktop-pov-${s}`);
  }
});

// 9) Aksesibilitas dasar: tiap gambar punya alt, tiap input punya label
await test('Aksesibilitas dasar: alt gambar & label form', 'desktop', async (page) => {
  for (const p of ['', 'meja/detail.html?id=obsidian-club', 'acara/checkout.html', 'mitra/']) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    const bad = await page.evaluate(() => {
      const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).length;
      const noLabel = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')].filter((el) => !(el.id && document.querySelector(`label[for="${el.id}"]`)) && !el.getAttribute('aria-label') && el.getAttribute('aria-hidden') !== 'true').length;
      return { noAlt, noLabel };
    });
    expect(!bad.noAlt && !bad.noLabel, `/${p}: ${bad.noAlt} gambar tanpa alt, ${bad.noLabel} input tanpa label`);
  }
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));

const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${results.length} uji lulus.`);
writeFileSync(resolve(out, 'results.json'), JSON.stringify(results, null, 1));
process.exit(pass === results.length ? 0 : 1);
