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

// Opsional: SHARD=1/4 menjalankan sebagian uji (bagian lain di proses terpisah), ONLY=kata menyaring nama uji.
const [SHARD, SHARDS] = (process.env.SHARD || '1/1').split('/').map(Number);
const ONLY = process.env.ONLY && new RegExp(process.env.ONLY, 'i');
let testNo = 0;
const PORT = SHARDS > 1 ? 4340 + SHARD : 4317;
const server = await preview({ root: appDir, preview: { port: PORT, strictPort: true }, build: { outDir: 'dist' }, logLevel: 'silent' });
const BASE = `http://localhost:${PORT}/`;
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
  if (ONLY ? !ONLY.test(name) : testNo++ % SHARDS !== SHARD - 1) return;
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
  expect(await page.locator('canvas:not([data-bowl]), [data-pov], .pov-viewport').count() === 0, 'ada viewer 3D di beranda');
  const hrefs = await page.locator('[data-clubs] a.cut, [data-venues] a.fv-item, [data-events] a.ed-main, [data-events] a.ed-item').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length === 11, `jumlah kartu ${hrefs.length}`);
  expect(hrefs.every((h) => /(meja|venue|acara)\/detail\.html\?id=/.test(h)), 'ada kartu tanpa tautan detail');
  await page.locator('[data-venues] a.fv-item').first().click();
  await page.waitForURL(/venue\/detail/);
  expect(await page.locator('form[data-inquiry]').count() === 1, 'formulir penawaran tidak muncul di detail');
});

// 2b) Beranda: klub, venue, acara; filter acara
await test('Beranda: 4 klub, 3 venue, filter acara, lengkung kursi', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const clubs = await page.locator('[data-clubs] a.cut').evaluateAll((as) => as.map((a) => a.href));
  expect(clubs.length === 4 && clubs.every((h) => /meja\/detail\.html\?id=/.test(h)), `klub salah: ${clubs}`);
  expect(await page.locator('[data-venues] a.fv-item').count() === 3, 'venue pilihan bukan 3');
  await page.click('[data-ed-filter] [data-ed="olahraga"]');
  const t = await page.locator('[data-events]').innerText();
  expect(/Olahraga/.test(t) && !/Nightlife/.test(t), 'filter acara olahraga tidak bekerja');
  expect((await page.locator('[data-ed-filter] [data-ed="olahraga"]').getAttribute('aria-pressed')) === 'true', 'chip filter tidak aktif');
  await page.locator('[data-bowl]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  const ink = await page.locator('[data-bowl]').evaluate((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 40).length);
  expect(ink > 2000, `lengkung kursi kosong (${ink})`);
  await page.locator('[data-clubs] a.cut').first().click();
  await page.waitForURL(/meja\/detail/);
});

// Laporan pengguna (Safari, layar laptop 1280×720): isi hero bertumpuk dengan bagian di bawahnya
await test('Hero: isi tidak bertumpuk di layar pendek', 'desktop', async (page) => {
  for (const [width, height] of [[1280, 720], [1280, 600], [1024, 640], [768, 1024], [390, 664]]) {
    await page.setViewportSize({ width, height });
    for (const p of ['', 'meja/', 'venue/', 'acara/']) {
      await page.goto(BASE + p, { waitUntil: 'load' });
      await page.waitForTimeout(1500); // animasi masuk selesai
      const bad = await page.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        const hero = document.querySelector('.cine'), out = [];
        const items = [document.querySelector('.site-header'), ...hero.querySelectorAll('h1, .lead, .cine-nav, .find')];
        for (let i = 1; i < items.length; i++) if (box(items[i]).top < box(items[i - 1]).bottom - 1) out.push(`${items[i].className || items[i].tagName} menindih`);
        if (box(items.at(-1)).bottom > box(hero).bottom) out.push('isi keluar dari hero');
        if (box(hero.nextElementSibling).top < box(hero).bottom - 1) out.push('bagian berikutnya menindih hero');
        return out;
      });
      expect(!bad.length, `/${p} ${width}×${height}: ${bad.join(', ')}`);
    }
  }
});

await test('Hero: garis penanda mengganti latar', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const before = await page.locator('[data-hero-label]').innerText();
  await page.locator('[data-hero] .bars button').last().click();
  await page.waitForTimeout(1200);
  expect((await page.locator('[data-hero-label]').innerText()) !== before, 'label hero tidak berganti');
  expect(await page.locator('.cine-slide.on img').last().evaluate((i) => i.complete && i.naturalWidth > 0), 'foto hero tidak termuat');
});

await test('Menu Discover: buka, tutup dengan Esc, menuju halaman', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const btn = page.locator('[aria-controls][aria-expanded]:visible').first();
  await btn.click();
  expect((await btn.getAttribute('aria-expanded')) === 'true', 'panel Discover tidak terbuka');
  await page.keyboard.press('Escape');
  expect((await btn.getAttribute('aria-expanded')) === 'false', 'Esc tidak menutup panel');
  await btn.click();
  await page.locator('.disc.open').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // tunggu panel selesai turun, berapa pun lambatnya mesin
  await page.locator('.disc a[href*="meja/"]').first().click();
  await page.waitForURL(/meja\//);
});

await test('Tentang: cara kerja per peran, akses awal, tautan lama', 'desktop', async (page) => {
  await page.goto(BASE + '#cara-kerja', { waitUntil: 'networkidle' });
  await page.waitForURL(/tentang\/#cara-kerja/);
  await page.click('[data-how-tabs] [data-how="venue"]');
  expect((await page.locator('[data-how-steps]').innerText()).includes('Pasang listing'), 'tab Partner venue tidak berganti');
  expect(await page.locator('#akses-awal form').count() === 1, 'form akses awal hilang');
});

await test('Penunjuk langkah: mengikuti pilihan tamu, bukan contoh otomatis', 'desktop', async (page) => {
  await page.goto(BASE + 'meja/detail.html?id=obsidian-club', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  expect(await page.locator('[data-flow] li.done').count() === 1, 'langkah dianggap selesai sebelum tamu memilih');
  await page.locator('.tbl:not(.booked):not(.dim)').first().click();
  expect(await page.locator('[data-flow] li.done').count() === 3, 'langkah tidak maju setelah memilih meja');
});

await test('Gerak dikurangi: konten langsung tampil, tanpa gulir halus', 'desktop', async (page) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  expect(!(await page.evaluate(() => document.documentElement.matches('.motion, .lenis'))), 'animasi tetap aktif');
  const hidden = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main .reveal, main p')].filter((e) => +getComputedStyle(e).opacity < 1).length);
  expect(hidden === 0, `${hidden} elemen tidak terlihat`);
});

await test('Tombol Back: kembali ke daftar dengan filter yang sama', 'desktop', async (page) => {
  await page.goto(BASE + 'venue/?city=Jakarta', { waitUntil: 'networkidle' });
  const n = await page.locator('[data-results] .card').count();
  await page.locator('[data-results] .card').first().click();
  await page.waitForURL(/detail/);
  await page.goBack({ waitUntil: 'networkidle' });
  expect(/city=Jakarta/.test(page.url()) && await page.locator('[data-results] .card').count() === n, 'filter hilang setelah Back');
});

await test('Tablet: tidak ada halaman yang melebar', 'desktop', async (page) => {
  for (const w of [768, 1024]) {
    await page.setViewportSize({ width: w, height: 1024 });
    for (const p of ['', 'venue/', 'venue/detail.html?id=aurelia-grand-ballroom', 'meja/', 'meja/detail.html?id=obsidian-club', 'acara/', 'acara/detail.html?id=neon-tide-tour', 'pov/', 'mitra/', 'tentang/']) {
      await page.goto(BASE + p, { waitUntil: 'load' });
      await page.waitForTimeout(300);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(o <= 1, `/${p} melebar ${o}px di ${w}px`);
    }
  }
});

await test('Beranda HP: menu, pencarian & kartu bisa disentuh', 'mobile', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.click('.menu-btn');
  expect(await page.locator('.mobile-nav.open').count() === 1, 'menu HP tidak terbuka');
  await page.keyboard.press('Escape');
  const small = await page.evaluate(() => [...document.querySelectorAll('.find .btn, .menu-btn, .chip, .seg button, .tabbar a, .bars button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 40; }).length);
  expect(small === 0, `${small} target sentuh lebih kecil dari 40px`);
});

// 2c) Semua tautan internal di header, footer, dan halaman utama tidak rusak
await test('Tautan internal: tidak ada 404', 'desktop', async (page) => {
  const seen = new Set();
  for (const p of ['', 'venue/', 'meja/', 'acara/', 'mitra/', 'venue/detail.html?id=aurelia-grand-ballroom']) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    (await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.href))).forEach((h) => { if (h.startsWith(BASE)) seen.add(h.split('#')[0]); });
  }
  const bad = [];
  for (const h of seen) { const r = await page.request.get(h); if (r.status() >= 400) bad.push(`${r.status()} ${h}`); }
  expect(!bad.length, `tautan rusak: ${bad.join(', ')}`);
});

// 2d) Ketersediaan venue: klik tanggal kosong mengisi formulir penawaran
await test('Venue: kalender ketersediaan mengisi tanggal formulir', 'desktop', async (page) => {
  await page.goto(BASE + 'venue/detail.html?id=aurelia-grand-ballroom', { waitUntil: 'networkidle' });
  const free = page.locator('[data-avail] button.free').first();
  const d = await free.getAttribute('data-d');
  await free.click();
  expect((await page.inputValue('#i-date')) === d, 'tanggal tidak terisi di formulir');
  expect(await page.locator('[data-avail] button.sel').count() === 1, 'tanggal terpilih tidak ditandai');
  expect(await page.locator('[data-avail] button.booked').first().isDisabled(), 'tanggal terpesan masih bisa diklik');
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

// 9) Bahasa: tombol ID/EN menerjemahkan halaman (termasuk teks dinamis) dan bisa kembali ke Indonesia
await test('Bahasa: tombol EN → Inggris, tombol ID → kembali Indonesia', 'desktop', async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  expect((await page.getAttribute('html', 'lang')) === 'id', 'bahasa awal bukan Indonesia');
  await Promise.all([page.waitForNavigation(), page.click('.header-actions [data-lang-toggle]')]);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  expect((await page.getAttribute('html', 'lang')) === 'en', 'lang tidak berubah ke en');
  expect((await page.locator('.home-hero .lead').innerText()).startsWith('Your destination'), 'teks hero belum diterjemahkan');
  expect((await page.locator('[data-clubs]').innerText()).includes('Nightclub'), 'kartu dinamis belum diterjemahkan');
  expect((await page.locator('#discover .hd p').innerText()).startsWith('Pick your club'), 'kalimat bagian klub belum diterjemahkan');
  // halaman lain tetap Inggris (disimpan di perangkat), termasuk teks dari JS
  await page.goto(BASE + 'meja/detail.html?id=obsidian-club', { waitUntil: 'networkidle' });
  await page.locator('.tbl:not(.booked):not(.dim)').first().click();
  await page.waitForTimeout(300);
  expect((await page.locator('[data-summary]').innerText()).includes('Estimated'), 'ringkasan meja belum diterjemahkan');
  await Promise.all([page.waitForNavigation(), page.click('.header-actions [data-lang-toggle]')]);
  await page.waitForLoadState('networkidle');
  expect((await page.getAttribute('html', 'lang')) === 'id', 'tidak kembali ke Indonesia');
  expect((await page.locator('[data-summary]').innerText()).includes('Perkiraan'), 'ringkasan tidak kembali ke Indonesia');
});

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
writeFileSync(resolve(out, SHARDS > 1 ? `results-${SHARD}.json` : 'results.json'), JSON.stringify(results, null, 1));
process.exit(pass === results.length ? 0 : 1);
