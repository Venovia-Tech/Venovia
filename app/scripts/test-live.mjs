// Uji mode LIVE (build staging) dengan Supabase TIRUAN: semua request ke *.supabase.co dicegat Playwright.
// Tujuannya menguji perilaku UI (pencarian dari database, login, halaman akun terlindungi, galat jaringan)
// tanpa menyentuh database sungguhan. Uji database sungguhan ada di supabase/tests.
// Jalankan: npm run build:staging && node scripts/test-live.mjs
import { chromium } from 'playwright';
import { preview } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLUBS } from '../src/js/data/clubs.js';

const OBS = CLUBS.find((c) => c.id === 'obsidian-club');

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// LIVE_BASE=https://…workers.dev/ → uji build yang sudah dideploy (Supabase tetap tiruan)
const server = process.env.LIVE_BASE ? null : await preview({ root: appDir, preview: { port: 4318, strictPort: true }, build: { outDir: 'dist-staging' }, logLevel: 'silent' });
const BASE = process.env.LIVE_BASE || 'http://localhost:4318/';
const browser = await chromium.launch();
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m); };

const USER = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'uji@contoh.id', email_confirmed_at: '2026-12-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Pengguna Uji' }, created_at: '2026-12-01T00:00:00Z' };
const venue = (i) => ({ slug: `venue-uji-${i}`, name: `Venue Uji ${i}`, category: 'ballroom', city_name: 'Jakarta', area: 'Sudirman', cover_url: 'img/banquet-hall.webp', cap_seated: 300, cap_max: 500, price_from: 25000000, response_time: '< 2 jam', has_pov: true, event_kinds: ['Pernikahan'], is_demo: true });

function mock({ failSearch = false, partner = null, staff = [] } = {}) {
  const calls = [];
  const ops = { human: false };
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
      if (u.pathname === '/rest/v1/rpc/club_live') {
        if (body.p_slug === 'klub-db') return json({ club_id: 'cdb', hold_minutes: 10, session: { id: 's9', open: true, multiplier: 1 }, tables: [{ id: 'tv1', code: 'V1', capacity: 8, min_spend: 6000000, deposit: 2000000, status: 'available' }, { id: 'tr1', code: 'R1', capacity: 4, min_spend: 2000000, deposit: 500000, status: 'reserved' }] });
        return json({ club_id: 'c1', hold_minutes: 10, session: { id: 's1', open: true, multiplier: 1 },
          tables: OBS.plan.tables.map((t, i) => ({ id: 't-' + t.id, code: t.id, capacity: t.cap, min_spend: t.min, deposit: t.min / 2, status: i === 0 ? 'held' : 'available' })) });
      }
      if (u.pathname === '/rest/v1/rpc/hold_table') return json({ booking_id: 'bk-table', reference: 'VNV-TBL00001', status: 'held' });
      if (u.pathname === '/rest/v1/rpc/event_live' && body.p_slug === 'konser-db') return json({ event_id: 'edb', on_sale: true, hold_minutes: 10, taken: ['A-A1'], categories: [{ category_id: 'k0', name: 'VIP', price: 500000, is_seated: true, remaining: 23, max_per_order: 6 }, { category_id: 'k1', name: 'Festival', price: 200000, is_seated: false, remaining: 300, max_per_order: 6 }] });
      if (u.pathname === '/rest/v1/rpc/event_live') return json({ event_id: 'e1', on_sale: true, hold_minutes: 10, taken: ['A1-A1'],
        categories: [['Festival (berdiri)', 1250000, false], ['VIP Seated', 2950000, true], ['Kategori 1 · Tribun samping', 1650000, true], ['Kategori 2 · Tribun belakang', 950000, true]]
          .map(([name, price, is_seated], i) => ({ category_id: 'cat' + i, name, price, is_seated, remaining: 50, max_per_order: 6 })) });
      if (u.pathname === '/rest/v1/rpc/hold_tickets_by_label') return json({ booking_id: 'bk-ticket', reference: 'VNV-TIK00001', status: 'held' });
      if (u.pathname === '/rest/v1/rpc/my_booking_detail') {
        const paid = body.p_booking_id === 'bk-paid';
        return json({ id: body.p_booking_id, reference: paid ? 'VNV-PAID0001' : 'VNV-TBL00001', pillar: 'table_reservation', status: paid ? 'confirmed' : 'held',
          starts_at: '2026-12-20T15:00:00Z', guest_count: 4, subtotal: 3750000, min_spend: 7500000, amount_due_now: 3750000, amount_paid: paid ? 3750000 : 0, amount_refunded: 0,
          hold_expires_at: new Date(Date.now() + 9 * 60e3).toISOString(), now: new Date().toISOString(), title: 'Obsidian Club', slug: 'obsidian-club', contact_name: 'Pengguna Uji',
          items: [{ description: 'Deposit meja V1', quantity: 1, unit_price: 3750000, amount: 3750000 }],
          passes: paid ? [{ id: 'p1', label: 'Meja V1', status: 'valid', kind: 'table_pass', token: 'tok_' + 'x'.repeat(40) }] : [] });
      }
      if (u.pathname === '/functions/v1/payments-create') {
        const back = body.success_url;
        return json({ payment_id: 'pay1', checkout_url: BASE + `saya/bayar-simulasi.html?ext=VNV-TBL00001-deposit-x&amount=3750000&ref=VNV-TBL00001&back=${encodeURIComponent(back)}` });
      }
      if (u.pathname === '/functions/v1/payments-simulate') return json({ result: body.outcome === 'PAID' && body.external_id ? 'confirmed' : 'x' });
      if (u.pathname === '/rest/v1/rpc/check_in') return json(body.p_token === 'tok-baik' ? { result: 'ok', label: 'Meja V1', holder: 'Pengguna Uji', reference: 'VNV-PAID0001', guest_count: 4 } : { result: 'invalid' });
      if (u.pathname === '/rest/v1/rpc/my_bookings') return json([{ id: 'b1', reference: 'VNV-AB12CD34', pillar: 'table_reservation', status: 'awaiting_payment', starts_at: '2026-12-20T15:00:00Z', guest_count: 6, min_spend: 5000000, amount_due_now: 1500000, amount_paid: 0, hold_expires_at: '2026-12-13T10:00:00Z', created_at: '2026-12-13T09:50:00Z', title: 'Obsidian Club', slug: 'obsidian-club', valid_passes: 0 }]);
      // ---- Listing dari database (bukan demo) ----
      if (u.pathname === '/rest/v1/rpc/public_listing') {
        const base = { status: 'published', is_demo: false, partner_name: 'Mitra Uji', city_name: 'Bandung', photos: [], cover_url: null };
        if (body.p_slug === 'gedung-db') return json({ ...base, slug: 'gedung-db', name: 'Gedung Database Uji', category: 'ballroom', area: 'Dago', description: 'Aula dari database.', amenities: ['AC'], event_kinds: ['Seminar'], capacity_max: 500, price_from: 8000000, response_time: '24 jam',
          spaces: [{ name: 'Aula', capacity_seated: 300, capacity_standing: 500, size_m2: 600, layouts: [], price_per_hour: 2000000, min_hours: 4, packages: [{ name: 'Paket A', price: 10000000, unit: 'per_event' }] }] });
        if (body.p_slug === 'konser-db') return json({ ...base, slug: 'konser-db', title: 'Konser Database Uji', category: 'konser', venue_name: 'Gedung Database Uji', starts_at: '2027-01-20T12:30:00Z', lineup: ['Band Uji'], seating_mode: 'mixed',
          categories: [{ name: 'VIP', price: 500000, is_seated: true, sections: [{ section: 'A', rows: 3, cols: 8 }] }, { name: 'Festival', price: 200000, is_seated: false, sections: [] }] });
        if (body.p_slug === 'klub-db') return json({ ...base, slug: 'klub-db', name: 'Klub Database Uji', type: 'lounge', music: ['House'], min_age: 21, schedule: { fri: { open: '22:00', close: '03:00' } },
          tables: [{ code: 'V1', category: 'vip', capacity: 8, min_spend: 6000000, deposit: 2000000, x: 20, y: 30, w: 8, h: 5 }, { code: 'R1', category: 'regular', capacity: 4, min_spend: 2000000, deposit: 500000, x: 50, y: 40 }] });
        return json(null);
      }
      // ---- Konsol admin ----
      if (u.pathname === '/rest/v1/rpc/my_staff_roles') return json(staff);
      if (u.pathname === '/rest/v1/rpc/ops_overview') return json({ days: body.p_days, mode: 'test', waiting: 2, human_active: 1, conversations: 5, messages_in: 9, replies_ai: 7, replies_human: 2, failed_sends: 0, handovers: 2, ai_errors: 0, ai_cost_usd: 0.4, reservations: 3, reservations_confirmed: 1, deposits_paid: 2500000, median_reply_seconds: 6,
        daily: [{ date: '2026-12-25', in: 4, ai: 3, human: 1, reservations: 1, cost_usd: 0.2 }, { date: '2026-12-26', in: 5, ai: 4, human: 1, reservations: 2, cost_usd: 0.2 }], handover_reasons: [{ reason: '<img src=x onerror=alert(1)>', n: 2 }] });
      if (u.pathname === '/rest/v1/rpc/ops_conversations') return json([{ id: 'cv1', handler: ops.human ? 'human' : 'ai', ai_enabled: true, needs_human: false, unread_count: 1, last_message_at: new Date().toISOString(), window_open: true, name: '<b>Rina</b>', phone: '6281200000001', last: { body: 'Halo', sender: 'customer', type: 'text' } }]);
      if (u.pathname === '/rest/v1/rpc/ops_conversation') return json({ conversation: { id: 'cv1', handler: ops.human ? 'human' : 'ai', ai_enabled: true, needs_human: false, unread_count: 0, window_open: true }, customer: { id: 'cu1', display_name: '<b>Rina</b>', wa_phone: '6281200000001' },
        messages: [{ id: 1, direction: 'in', sender: 'customer', type: 'text', body: '<script>window.__xss=1</script>', status: 'received', created_at: new Date().toISOString() }], bookings: [] });
      if (u.pathname === '/rest/v1/rpc/ops_take_over') { ops.human = body.p_take; return route.fulfill({ status: 204 }); }
      if (u.pathname === '/functions/v1/whatsapp-admin') return json({ ok: true });
      if (u.pathname === '/rest/v1/rpc/admin_overview') return json({ customers: 120, partners: { submitted: 2, verified: 5 }, listings_pending: 3, listings_published: 4, month_bookings: 9, month_gmv: 45000000, month_commission_earned: 900000, month_commission_pending: 300000, pending_venue_requests: 1, refunds_open: 1, payouts_open: 0, support_open: 2, payment_events_unprocessed: 0, reviews_flagged: 0 });
      if (u.pathname === '/rest/v1/rpc/admin_listings') return json([{ kind: 'venue', id: 'lv1', slug: 'gedung-db', name: 'Gedung Tinjau', status: 'pending_review', is_demo: false, is_featured: false, city_id: 'bandung', updated_at: '2026-12-13T03:00:00Z', partner_id: 'p1', partner: 'Mitra Uji', partner_status: 'verified' }]);
      if (u.pathname === '/rest/v1/rpc/admin_set_listing_status') return route.fulfill({ status: 204 });
      if (u.pathname === '/rest/v1/rpc/admin_commission_rules') return json([{ id: 'r1', pillar: 'event_ticket', partner_id: null, partner: null, basis: 'ticket_total', rate_bps: 500, cap_amount: null, active_from: '2026-12-01T00:00:00Z', active_until: null, note: 'Keputusan 13 Des', current: true }]);
      if (u.pathname === '/rest/v1/rpc/admin_partners') return json({ total: 1, items: [{ id: 'p1', display_name: 'Mitra Uji', status: 'verified', type: 'venue_owner', docs: 1, docs_pending: 0, listings: 1, bookings: 0 }] });
      if (u.pathname === '/rest/v1/rpc/commission_report') return json([]);
      if (u.pathname === '/rest/v1/rpc/admin_set_commission_rule') return json('r2');
      // ---- Portal mitra ----
      const one = (row) => ((req.headers().accept || '').includes('vnd.pgrst.object') ? json(row) : json([row]));
      if (u.pathname === '/rest/v1/rpc/my_partners') return json(partner ? [partner] : []);
      if (u.pathname === '/rest/v1/rpc/register_partner') return json('22222222-2222-4222-8222-222222222222');
      if (u.pathname === '/rest/v1/rpc/partner_dashboard') return json({ upcoming: 3, pending_requests: 2, awaiting_payment: 1, month_gross: 12500000, month_bookings: 4, month_commission: 625000, month_tickets: 10, checkins_today: 5, unsettled_net: 9000000, listings: { venues: { published: 1 } } });
      if (u.pathname === '/rest/v1/rpc/partner_bookings') return json({ total: 1, items: [{ id: 'pb1', reference: 'VNV-VEN00001', pillar: 'venue_rental', status: 'pending', starts_at: '2027-01-10T03:00:00Z', guest_count: 200, contact_name: 'Tamu Uji', contact_phone: '+6281111111', amount_paid: 0, amount_refunded: 0, listing: 'Grand Ballroom Uji', items: 'Ruang utama 6 jam', checked_in: 0, commission: null }] });
      if (u.pathname === '/rest/v1/rpc/partner_respond_venue_request') return json({ status: 'awaiting_payment' });
      if (u.pathname === '/rest/v1/venues' && req.method() === 'POST') return one({ id: 'v-new' });
      if (u.pathname === '/rest/v1/venues' && u.searchParams.get('id') === 'eq.v-new') return one({ id: 'v-new', partner_id: partner?.id, slug: 'aula-uji-abcd', name: 'Aula Uji', category: 'ballroom', city_id: 'jakarta', status: 'draft', photos: [], amenities: [], event_kinds: [] });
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
  await page.waitForSelector('[data-live-form]');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'salah-sekali');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForSelector('text=Email atau kata sandi salah');
});

await test('Masuk → Akun saya: pesanan dari database tampil, lalu keluar', async (page) => {
  await page.goto(BASE + 'masuk/?next=saya%2F');
  await page.waitForSelector('[data-live-form]');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'sandi-benar-123');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForURL(/saya\//, { waitUntil: 'commit' });
  await page.waitForSelector('text=VNV-AB12CD34');
  await page.waitForSelector('text=Menunggu pembayaran');
  await page.click('[data-tab=profil]');
  await page.waitForSelector('#p-name');
  expect(await page.inputValue('#p-name') === 'Pengguna Uji', 'profil tidak termuat');
  await page.click('[data-logout]');
  await page.waitForURL(/masuk\/$/);
  await page.waitForSelector('text=Masuk');
});

// Masuk lewat formulir (sesi tersimpan di localStorage halaman)
async function login(page) {
  await page.goto(BASE + 'masuk/');
  await page.waitForSelector('[data-live-form]');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'sandi-benar-123');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForURL(/saya\//, { waitUntil: 'commit' });
  await page.waitForSelector('[data-logout]');
}

await test('Meja: status dari database, tahan meja di server → halaman pesanan dengan hitung mundur', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'meja/detail.html?id=obsidian-club');
  await page.waitForFunction(() => document.querySelector('.tbl[data-id="S1"]')?.dataset.status === 'booked');
  await page.click('.tbl[data-id="V1"]');
  await page.fill('#r-name', 'Pengguna Uji');
  await page.fill('#r-wa', '081234567890');
  if (!(await page.inputValue('#r-email'))) await page.fill('#r-email', 'uji@contoh.id');
  await page.check('[data-res] [name=agree]');
  await page.click('[data-res] button[type=submit]');
  await page.waitForURL(/saya\/pesanan(\.html)?\?id=bk-table/);
  await page.waitForSelector('text=VNV-TBL00001');
  await page.waitForSelector('[data-countdown]');
  const call = m.calls.find((c) => c.path.endsWith('/hold_table'));
  expect(call.body.p_table_id === 't-V1' && call.body.p_contact_phone === '+6281234567890' && call.body.p_idempotency_key, 'parameter hold_table salah');
});

await test('Tiket: kursi terambil abu-abu, tahan tiket per label kursi → halaman pesanan', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'acara/detail.html?id=neon-tide-tour');
  await page.waitForFunction(() => document.querySelector('.seat[data-id="A1-A1"]')?.classList.contains('sold'));
  await page.click('.seat[data-id="A1-A3"]');
  await page.click('[data-checkout]');
  await page.waitForURL(/saya\/pesanan(\.html)?\?id=bk-ticket/);
  const call = m.calls.find((c) => c.path.endsWith('/hold_tickets_by_label'));
  expect(call.body.p_slug === 'neon-tide-tour' && call.body.p_seat_labels.includes('A1-A3'), 'label kursi tidak terkirim');
});

await test('Bayar: server membuat tagihan → halaman simulasi → kembali ke pesanan (status dari server)', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'saya/pesanan.html?id=bk-table');
  await page.click('[data-pay]');
  await page.waitForURL(/bayar-simulasi(\.html)?/);
  await page.click('[data-out="PAID"]');
  await page.waitForURL(/pesanan(\.html)?\?id=bk-table&paid=1/);
  const create = m.calls.find((c) => c.path.endsWith('payments-create'));
  expect(create.body.booking_id === 'bk-table' && !('amount' in create.body), 'frontend tidak boleh mengirim jumlah');
  expect(m.calls.some((c) => c.path.endsWith('payments-simulate')), 'simulasi tidak memanggil server');
});

await test('Pesanan lunas: QR e-ticket digambar di perangkat', async (page) => {
  await login(page);
  await page.goto(BASE + 'saya/pesanan.html?id=bk-paid');
  await page.waitForSelector('[data-qr] svg');
  await page.waitForSelector('text=Terkonfirmasi');
});

await test('Mitra: pemindai check-in menampilkan hasil dari server', async (page) => {
  await login(page);
  await page.goto(BASE + 'mitra/scan.html');
  await page.fill('#s-code', 'tok-baik');
  await page.click('[data-manual] button');
  await page.waitForSelector('text=Boleh masuk');
  await page.fill('#s-code', 'palsu');
  await page.click('[data-manual] button');
  await page.waitForSelector('text=QR tidak dikenal');
});

await test('Daftar: validasi sandi < 8 karakter & persetujuan', async (page) => {
  await page.goto(BASE + 'masuk/?mode=daftar');
  await page.waitForSelector('[data-live-form]');
  await page.fill('#a-name', 'Uji');
  await page.fill('#a-email', 'uji@contoh.id');
  await page.fill('#a-pw', 'pendek');
  await page.click('[data-live-form] button[type=submit]');
  await page.waitForSelector('text=Setujui syarat untuk lanjut');
});

const PARTNER = { id: '22222222-2222-4222-8222-222222222222', display_name: 'Mitra Uji', type: 'venue_owner', status: 'verified', role: 'owner', slug: 'mitra-uji' };

await test('Mitra: belum punya akun mitra → formulir pendaftaran memanggil register_partner', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'mitra/dashboard.html');
  await page.waitForSelector('text=Daftar sebagai mitra');
  await page.selectOption('[data-onboard] [name=type]', 'club_lounge');
  await page.fill('[data-onboard] [name=display_name]', 'Klub Uji');
  await page.fill('[data-onboard] [name=email]', 'klub@contoh.id');
  await page.fill('[data-onboard] [name=phone]', '081234567890');
  await page.click('[data-onboard] button[type=submit]');
  await page.waitForFunction(() => location.hash === '#profil');
  const call = m.calls.find((c) => c.path.endsWith('/register_partner'));
  expect(call && call.body.p_type === 'club_lounge' && call.body.p_phone === '+6281234567890' && /^klub-uji-/.test(call.body.p_slug), 'parameter register_partner salah');
});

await test('Mitra: ringkasan dari database, pesanan venue bisa diterima', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'mitra/dashboard.html');
  await page.waitForSelector('text=Mitra Uji');
  await page.waitForSelector('text=Rp12.500.000');
  if (process.env.SHOTS) await page.screenshot({ path: resolve(appDir, 'test-results/live-mitra-dashboard.png'), fullPage: true });
  await page.click('[data-tab=pesanan]');
  await page.waitForSelector('text=VNV-VEN00001');
  await page.click('[data-act=approve]');
  await page.waitForFunction(() => document.body.innerText.includes('48 jam'));
  const call = m.calls.find((c) => c.path.endsWith('/partner_respond_venue_request'));
  expect(call.body.p_booking_id === 'pb1' && call.body.p_approve === true, 'persetujuan tidak terkirim');
}, { partner: PARTNER });

await test('Mitra: tambah venue sebagai draf (partner_id dari akun) → editor ruang & status', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'mitra/dashboard.html#listing');
  await page.click('[data-new=venue]');
  await page.fill('[data-base] [name=name]', 'Aula Uji');
  await page.click('[data-base] button[type=submit]');
  await page.waitForSelector('text=Ruang & paket');
  await page.waitForSelector('text=Kirim untuk ditinjau');
  const ins = m.calls.find((c) => c.path === '/rest/v1/venues' && c.body && c.body.name === 'Aula Uji');
  expect(ins && ins.body.partner_id === PARTNER.id && !('status' in ins.body) && /^aula-uji-/.test(ins.body.slug), 'insert venue salah');
}, { partner: PARTNER });

await test('Listing database: venue mitra tampil dari database, tanpa tur 3D palsu', async (page) => {
  await page.goto(BASE + 'venue/detail.html?id=gedung-db');
  await page.waitForSelector('text=Gedung Database Uji');
  await page.waitForSelector('text=Tur 3D belum tersedia');
  expect(!(await page.locator('canvas').count()), 'tidak boleh ada kanvas 3D');
  expect((await page.locator('[data-packages]').textContent()).includes('Paket A'), 'paket dari database tidak tampil');
});

await test('Listing database: acara dengan kursi dari mitra (kursi terambil dari server)', async (page, m) => {
  await page.goto(BASE + 'acara/detail.html?id=konser-db');
  await page.waitForSelector('text=Konser Database Uji');
  await page.waitForSelector('.seat[data-id="A-C8"]', { state: 'attached' });
  await page.waitForFunction(() => document.querySelector('.seat[data-id="A-A1"]')?.classList.contains('sold'));
  expect(await page.locator('.seat').count() === 24, 'jumlah kursi bukan 24');
  expect((await page.locator('[data-tickets]').textContent()).includes('Festival'), 'kategori berdiri tidak tampil');
  expect(m.calls.some((c) => c.path.endsWith('/event_live') && c.body.p_slug === 'konser-db'), 'status kursi tidak diambil dari server');
});

await test('Listing database: denah meja klub dari mitra, status dari server', async (page) => {
  await page.goto(BASE + 'meja/detail.html?id=klub-db');
  await page.waitForSelector('text=Klub Database Uji');
  await page.waitForFunction(() => document.querySelector('.tbl[data-id="R1"]')?.dataset.status === 'booked');
  expect(await page.locator('.tbl').count() === 2, 'jumlah meja bukan 2');
});

await test('Admin: akun tanpa peran staf ditolak', async (page) => {
  await login(page);
  await page.goto(BASE + 'admin/');
  await page.waitForSelector('text=Khusus tim VENOVIA');
});

await test('Admin (moderator): ringkasan dari database, tayangkan listing; tab keuangan tidak muncul', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'admin/');
  await page.waitForSelector('text=Rp45.000.000');
  if (process.env.SHOTS) await page.screenshot({ path: resolve(appDir, 'test-results/live-admin.png'), fullPage: true });
  expect(!(await page.locator('[data-tab=keuangan]').count()), 'moderator tidak boleh melihat tab keuangan');
  await page.click('[data-tab=listing]');
  await page.waitForSelector('text=Gedung Tinjau');
  await page.click('[data-pub]');
  await page.waitForFunction(() => document.body.innerText.includes('Listing tayang'));
  const call = m.calls.find((c) => c.path.endsWith('/admin_set_listing_status'));
  expect(call.body.p_kind === 'venue' && call.body.p_id === 'lv1' && call.body.p_status === 'published', 'parameter moderasi salah');
}, { staff: ['moderator'] });

await test('Admin (keuangan): tarif komisi baru dikirim dalam basis poin + catatan wajib', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'admin/#komisi');
  await page.waitForSelector('text=Keputusan 13 Des');
  await page.click('text=+ Tetapkan tarif baru');
  await page.selectOption('[data-rule] [name=pillar]', 'event_ticket');
  await page.selectOption('[data-rule] [name=basis]', 'ticket_total');
  await page.fill('[data-rule] [name=rate]', '4.5');
  await page.fill('[data-rule] [name=note]', 'Uji');
  await page.click('[data-rule] button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Tarif disimpan'));
  const call = m.calls.find((c) => c.path.endsWith('/admin_set_commission_rule'));
  expect(call.body.p_rate_bps === 450 && call.body.p_partner_id === null && call.body.p_note === 'Uji', 'parameter tarif salah');
}, { staff: ['finance'] });

await test('AI Operations: ringkasan dari database; peran keuangan tidak melihat percakapan', async (page) => {
  await login(page);
  await page.goto(BASE + 'admin/operasi.html');
  await page.waitForSelector('text=Rp2.500.000');
  expect(!(await page.locator('[data-nav=percakapan]').count()) && (await page.locator('[data-nav=pembayaran]').count()) === 1, 'menu tidak sesuai peran');
  expect(!(await page.locator('img[src=x]').count()), 'teks dari database dirender sebagai HTML');
}, { staff: ['finance'] });

await test('AI Operations: buka chat, ambil alih, balas; isi pesan tidak dijalankan sebagai HTML', async (page, m) => {
  await login(page);
  await page.goto(BASE + 'admin/operasi.html#percakapan');
  await page.click('.item');
  await page.click('[data-take]');
  await page.waitForSelector('[data-give]');
  await page.fill('.composer textarea', 'Halo, saya dari tim VENOVIA');
  await page.click('.composer button');
  await page.waitForFunction(() => document.querySelector('.composer textarea').value === '');
  const sent = m.calls.find((c) => c.path.endsWith('/whatsapp-admin'));
  expect(sent.body.action === 'send' && sent.body.conversation_id === 'cv1' && sent.body.body.startsWith('Halo'), 'balasan salah');
  expect(!(await page.evaluate(() => window.__xss)), 'skrip dari pesan pelanggan berjalan');
}, { staff: ['support'] });

await test('QR WhatsApp: tautan valid menampilkan QR, tautan rusak menampilkan petunjuk', async (page, m) => {
  await page.goto(BASE + 'saya/pass.html#tok_' + 'x'.repeat(40));
  await page.waitForSelector('[data-qr] svg');
  expect(!m.calls.some((c) => JSON.stringify(c).includes('tok_')), 'token terkirim ke server');
  await page.goto('about:blank'); await page.goto(BASE + 'saya/pass.html');
  await page.waitForSelector('text=Tautan QR tidak lengkap');
});

await browser.close();
await server?.close();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} uji mode live lulus.`);
process.exit(pass === results.length ? 0 : 1);
