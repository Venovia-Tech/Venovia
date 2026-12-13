// Uji mode LIVE (build staging) dengan Supabase TIRUAN: semua request ke *.supabase.co dicegat Playwright.
// Tujuannya menguji perilaku UI (pencarian dari database, login, halaman akun terlindungi, galat jaringan)
// tanpa menyentuh database sungguhan. Uji database sungguhan ada di supabase/tests.
// Jalankan: npm run build:staging && node scripts/test-live.mjs
import { chromium } from 'playwright';
import { preview } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await preview({ root: appDir, preview: { port: 4318, strictPort: true }, build: { outDir: 'dist-staging' }, logLevel: 'silent' });
const BASE = 'http://localhost:4318/';
const browser = await chromium.launch();
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

const USER = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'uji@contoh.id', email_confirmed_at: '2026-12-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Pengguna Uji' }, created_at: '2026-12-01T00:00:00Z' };
const venue = (i) => ({ slug: `venue-uji-${i}`, name: `Venue Uji ${i}`, category: 'ballroom', city_name: 'Jakarta', area: 'Sudirman', cover_url: 'img/banquet-hall.webp', cap_seated: 300, cap_max: 500, price_from: 25000000, response_time: '< 2 jam', has_pov: true, event_kinds: ['Pernikahan'], is_demo: true });

function mock({ failSearch = false } = {}) {
  const calls = [];
  return {
    calls,
    async route(route) {
      const req = route.request();
      const u = new URL(req.url());
      const body = req.postData() ? JSON.parse(req.postData()) : {};
      calls.push({ path: u.pathname, body });
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (u.pathname === '/auth/v1/token') {
        if (body.password !== 'sandi-benar-123') return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
        const now = Math.floor(Date.now() / 1000);
        return json({ access_token: 'x.' + Buffer.from(JSON.stringify({ sub: USER.id, exp: now + 3600 })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: USER });
      }
      if (u.pathname === '/auth/v1/user') return json(USER);
      if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
      if (u.pathname === '/rest/v1/rpc/search_venues') {
        if (failSearch) return json({ message: 'boom' }, 500);
        const items = Array.from({ length: Math.min(body.p_limit, 15 - body.p_offset) }, (_, i) => venue(body.p_offset + i + 1));
        return json({ total: 15, items });
      }
      if (u.pathname === '/rest/v1/rpc/my_favorites') return json([]);
      if (u.pathname === '/rest/v1/rpc/my_bookings') return json([{ id: 'b1', reference: 'VNV-AB12CD34', pillar: 'table_reservation', status: 'awaiting_payment', starts_at: '2026-12-20T15:00:00Z', guest_count: 6, min_spend: 5000000, amount_due_now: 1500000, amount_paid: 0, hold_expires_at: '2026-12-13T10:00:00Z', created_at: '2026-12-13T09:50:00Z', title: 'Obsidian Club', slug: 'obsidian-club', valid_passes: 0 }]);
      if (u.pathname === '/rest/v1/profiles') {
        const row = { full_name: 'Pengguna Uji', phone: null, city_id: 'jakarta', marketing_opt_in: false };
        return (req.headers().accept || '').includes('vnd.pgrst.object') ? json(row) : json([row]);
      }
      return json([]);
    },
  };
}

async function test(name, fn, opts) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const m = mock(opts);
  await page.route(/supabase\.co\//, (r) => m.route(r));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let err = null;
  try { await fn(page, m); } catch (e) { err = e.message.split('\n')[0]; }
  await ctx.close();
  const ok = !err && !errors.length;
  results.push(ok);
  console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${name}${ok ? '' : '  → ' + (err || errors.join(' | '))}`);
}

await test('Venue: hasil dari database + Muat lebih banyak (paginasi server)', async (page, m) => {
  await page.goto(BASE + 'venue/?city=Jakarta');
  await page.waitForSelector('text=Venue Uji 1');
  expect(await page.locator('[data-count]').textContent() === '15', 'jumlah total bukan 15');
  expect(await page.locator('[data-results] .card').count() === 12, 'halaman pertama bukan 12 kartu');
  await page.click('[data-more]');
  await page.waitForSelector('text=Venue Uji 15');
  expect(!(await page.locator('[data-more]').count()), 'tombol muat lagi masih ada');
  const call = m.calls.find((c) => c.path.endsWith('search_venues'));
  expect(call.body.p_city === 'jakarta', 'filter kota tidak dikirim ke database');
  expect((await page.locator('[data-src-badge]').textContent()).includes('database'), 'label sumber data salah');
});

await test('Venue: galat jaringan menampilkan pesan + Coba lagi', async (page) => {
  await page.goto(BASE + 'venue/');
  await page.waitForSelector('text=Gagal memuat data');
  expect(await page.locator('[data-retry]').count() === 1, 'tidak ada tombol coba lagi');
}, { failSearch: true });

await test('Akun: tanpa login diarahkan ke halaman masuk', async (page) => {
  await page.goto(BASE + 'saya/');
  await page.waitForURL(/masuk\/\?next=/);
  await page.waitForSelector('text=Silakan masuk untuk melanjutkan');
});

await test('Masuk: sandi salah ditolak dengan pesan jelas', async (page) => {
  await page.goto(BASE + 'masuk/');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'salah-sekali');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForSelector('text=Email atau kata sandi salah');
});

await test('Masuk → Akun saya: pesanan dari database tampil, lalu keluar', async (page) => {
  await page.goto(BASE + 'masuk/?next=saya%2F');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'sandi-benar-123');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForURL(/saya\/(#.*)?$/);
  await page.waitForSelector('text=VNV-AB12CD34');
  await page.waitForSelector('text=Menunggu pembayaran');
  await page.click('[data-tab=profil]');
  await page.waitForSelector('#p-name');
  expect(await page.inputValue('#p-name') === 'Pengguna Uji', 'profil tidak termuat');
  await page.click('[data-logout]');
  await page.waitForURL(/masuk\/$/);
  await page.waitForSelector('text=Masuk');
});

await test('Daftar: validasi sandi < 8 karakter & persetujuan', async (page) => {
  await page.goto(BASE + 'masuk/?mode=daftar');
  await page.fill('#a-name', 'Uji');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'pendek');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForSelector('text=Setujui syarat untuk lanjut');
});

await browser.close();
await server.close();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} uji mode live lulus.`);
process.exit(pass === results.length ? 0 : 1);
