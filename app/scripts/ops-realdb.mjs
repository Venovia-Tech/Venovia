// Uji lokal dashboard AI Operations memakai database Postgres LOKAL sungguhan (bukan tiruan) lewat pencegatan Playwright.
// Data contoh DEMO dibuat di database uji. Jalankan setelah `npm test` di supabase/: node scripts/ops-realdb.mjs [folder-screenshot]
import { chromium, devices } from 'playwright';
import { preview } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { admin, asUser, asService, createUser, closeAll } from '../../supabase/tests/helpers.mjs';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2];
const su = await admin(), svc = await asService();
const uid = await createUser(su, 'Admin Uji');
await su.query(`insert into staff_roles (user_id, role) values ($1, 'admin')`, [uid]);
const adm = await asUser(uid);

const call = async (c, fn, args) => {
  const k = Object.keys(args || {});
  const vals = k.map((x) => (args[x] && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]));
  const { rows } = await c.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, vals);
  return rows[0].r;
};
const say = (p, n, b) => call(svc, 'wa_ingest_message', { p_wa_message_id: randomUUID(), p_phone: p, p_user_id: null, p_name: n, p_type: 'text', p_body: b });

await su.query(`update ai_settings set mode = 'live'`);
const m = await say('6281200000001', 'Rina (DEMO)', 'Halo, ada meja untuk 4 orang Sabtu ini?');
const t = await call(svc, 'wa_claim_turn', { p_conversation_id: m.conversation_id });
if (t.claimed) {
  await call(svc, 'wa_ai_reply', { p_conversation_id: m.conversation_id, p_token: t.token, p_upto: t.upto, p_body: 'Halo Rina! Ada. Klub mana yang kamu minati?' });
  await call(svc, 'wa_finish_turn', { p_conversation_id: m.conversation_id, p_token: t.token });
}
const h = await say('6281200000002', 'Bimo (DEMO)', 'Saya mau refund');
await call(svc, 'ai_handover_to_admin', { p_conversation_id: h.conversation_id, p_reason: 'Pelanggan meminta refund' });

const server = await preview({ root: appDir, preview: { port: 4319, strictPort: true }, build: { outDir: 'dist-staging' }, logLevel: 'silent' });
const browser = await chromium.launch();
const errors = [];
const USER = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'admin@uji.local', user_metadata: {}, app_metadata: {} };
const now = Math.floor(Date.now() / 1000);
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: uid, exp: now + 3600 })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: USER };
const PAGE = 'http://localhost:4319/admin/operasi.html#';
const VIEWS = ['ringkasan', `percakapan/${m.conversation_id}`, 'percakapan', 'handover', 'aktivitas', 'uji', 'reservasi', 'pembayaran', 'pelanggan', 'venue', 'klub', 'meja', 'pengaturan', 'laporan'];

for (const [name, opt] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['hp', devices['iPhone 13']]]) {
  const { defaultBrowserType, ...ctxOpt } = opt;
  const ctx = await browser.newContext(ctxOpt);
  await ctx.addInitScript((s) => location.protocol !== 'about:' && localStorage.setItem('sb-izsczwsncsdgqgfkxkhs-auth-token', JSON.stringify(s)), session);
  await ctx.route('**/*.supabase.co/**', async (r) => {
    const u = new URL(r.request().url());
    const json = (d, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(d ?? null) });
    if (r.request().method() === 'OPTIONS') return json({});
    if (u.pathname.startsWith('/auth')) return json(USER);
    const body = r.request().postDataJSON() || {};
    if (u.pathname.includes('/functions/')) {
      if (body.action === 'status') return json({ claude: false, whatsapp_send: false, whatsapp_webhook: false, cron: false, payments: 'simulator', site: true, webhook_url: 'https://contoh/functions/v1/whatsapp-webhook' });
      return json({ error: 'WHATSAPP_NOT_CONFIGURED' }, 409);
    }
    try { return json(await call(adm, u.pathname.split('/rpc/')[1], body)); } catch (e) { errors.push(`${u.pathname} ${e.message}`); return json({ message: e.message, code: e.code }, 400); }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (c) => { if (c.type() === 'error' && !/409/.test(c.text())) errors.push(`${name} console: ${c.text()}`); });
  const go = async (id) => {
    await page.goto('about:blank');
    await page.goto(PAGE + id);
    await page.waitForFunction(() => { const v = document.querySelector('[data-view]'); return v && !/Memuat…|Memeriksa…/.test(v.innerText); });
    await page.waitForTimeout(150);
  };
  for (const id of VIEWS) {
    await go(id);
    const bad = await page.evaluate(() => ({ notice: document.querySelector('.view > .notice.bad')?.innerText, over: document.documentElement.scrollWidth - innerWidth }));
    if (bad.notice || bad.over > 0) errors.push(`${name} ${id}: ${JSON.stringify(bad)}`);
    if (shots) await page.screenshot({ path: `${shots}/${name}-${id.split('/')[0]}${id.includes('/') ? '-buka' : ''}.png` });
  }
  if (name === 'desktop') {
    await go('percakapan/' + m.conversation_id);
    await page.click('[data-take]');
    await page.waitForSelector('[data-give]');
    if ((await su.query('select handler from conversations where id = $1', [m.conversation_id])).rows[0].handler !== 'human') errors.push('ambil alih tidak tersimpan');
    await page.click('[data-give]');
    await page.waitForSelector('[data-take]');
    await page.fill('.composer textarea', 'Halo');
    await page.press('.composer textarea', 'Enter');
    await page.waitForSelector('text=WhatsApp belum disambungkan');
    if (await page.inputValue('.composer textarea') !== 'Halo') errors.push('draf hilang saat gagal kirim');
    await go('meja');
    await page.click('[data-edit]');
    await page.fill('.modal [name=deposit_amount]', '123000');
    await page.click('.modal [type=submit]');
    await page.waitForSelector('text=Rp123.000', { timeout: 6000 }).catch(async () => errors.push('ubah harga: ' + (await page.innerText('.toast'))));
    await go('pengaturan');
    await page.selectOption('[name=mode]', 'test');
    await page.fill('[name=test_numbers]', '0812 3456 7890');
    await page.click('form [type=submit]');
    await page.waitForSelector('text=Pengaturan tersimpan');
    await page.waitForSelector('.mode.test');
    await go('reservasi');
    await page.click('[data-ext]');
    await page.click('.modal [type=submit]');
    await page.waitForSelector('text=Waktu bayar ditambah');
  }
  await ctx.close();
}
await su.query(`update ai_settings set mode = 'off', test_numbers = '{}'`);
await browser.close();
await server.close();
await closeAll();
console.log(errors.length ? 'GAGAL\n' + [...new Set(errors)].join('\n') : 'Semua halaman dashboard lulus dengan database lokal (desktop + HP).');
process.exit(errors.length ? 1 : 0);
