// Uji M5: portal mitra — onboarding, isolasi data antar mitra, kelola listing, sesi, kursi, pesanan, laporan.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, asService, createUser, rpc, key, closeAll } from './helpers.mjs';

let su, anon, svc, ownerId, owner, other, partnerId;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];

before(async () => {
  su = await admin(); anon = await asAnon(); svc = await asService();
  await su.query(`select set_config('venovia.trusted', 'on', false)`);
  ownerId = await createUser(su, 'Pemilik Klub'); owner = await asUser(ownerId);
  other = await asUser(await createUser(su, 'Mitra Lain'));
});
after(async () => {
  // listing uji diarsipkan agar tidak memengaruhi uji pencarian (yang menghitung data demo)
  await su.query(`update clubs set status = 'archived' where partner_id = $1`, [partnerId]);
  await su.query(`update events set status = 'archived' where partner_id = $1`, [partnerId]);
  await closeAll();
});

test('Onboarding: daftar mitra → lengkapi profil & dokumen → ajukan verifikasi → admin setujui', async () => {
  partnerId = ok(await rpc(owner, 'register_partner', ['club_lounge', 'Klub Uji Satu', 'klub-uji-satu', 'klub@uji.id', '+628111111111', 'jakarta']));
  const mine = ok(await rpc(owner, 'my_partners', []));
  assert.equal(mine[0].role, 'owner');
  assert.match((await rpc(owner, 'submit_partner_verification', [partnerId])).error, /PROFILE_INCOMPLETE/);
  await owner.query(`update partners set legal_name = 'PT Klub Uji Satu' where id = $1`, [partnerId]);
  assert.match((await rpc(owner, 'submit_partner_verification', [partnerId])).error, /DOCUMENTS_REQUIRED/);
  await owner.query(`insert into partner_documents (partner_id, doc_type, storage_path, uploaded_by) values ($1, 'nib', $2, auth.uid())`, [partnerId, partnerId + '/nib.pdf']);
  ok(await rpc(owner, 'submit_partner_verification', [partnerId]));
  // mitra tidak bisa memverifikasi diri sendiri
  const r = await owner.query(`update partners set status = 'verified' where id = $1`, [partnerId]).catch((e) => e);
  assert.ok(r instanceof Error || (await one(su, `select status from partners where id = $1`, [partnerId])).status !== 'verified');
  const a = await createUser(su, 'Admin'); await su.query(`insert into staff_roles values ($1, 'admin')`, [a]);
  ok(await rpc(await asUser(a), 'admin_review_partner', [partnerId, true, 'Dokumen lengkap']));
  assert.equal((await one(su, `select status from partners where id = $1`, [partnerId])).status, 'verified');
});

test('Isolasi: mitra lain & pengunjung tidak melihat data mitra ini', async () => {
  assert.equal((await one(other, `select count(*)::int n from partners where id = $1`, [partnerId])).n, 0);
  assert.equal((await one(other, `select count(*)::int n from partner_documents where partner_id = $1`, [partnerId])).n, 0);
  assert.match((await rpc(other, 'partner_dashboard', [partnerId])).error, /FORBIDDEN/);
  assert.match((await rpc(other, 'partner_bookings', [partnerId])).error, /FORBIDDEN/);
  assert.match((await rpc(anon, 'partner_dashboard', [partnerId])).error, /permission denied|FORBIDDEN/);
});

let clubId;
test('Kelola klub: buat draf, meja, sesi massal; ajukan tinjauan; tidak bisa terbitkan sendiri', async () => {
  clubId = (await one(owner, `insert into clubs (partner_id, slug, name, type, city_id, area, status) values ($1, 'klub-uji-satu', 'Klub Uji Satu', 'club', 'jakarta', 'Kemang', 'draft') returning id`, [partnerId])).id;
  await owner.query(`insert into club_tables (club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h) values
    ($1, 'V1', 'vip', 8, 6000000, 2000000, 10, 10, 6, 4), ($1, 'R1', 'regular', 4, 2000000, 500000, 20, 10, 4, 4)`, [clubId]);
  const today = (await one(su, `select (now() at time zone 'Asia/Jakarta')::date d`)).d;
  const to = (await one(su, `select (now() at time zone 'Asia/Jakarta')::date + 13 d`)).d;
  const n = ok(await rpc(owner, 'partner_create_sessions', [clubId, today, to, [5, 6], '22:00', 6, 1]));
  assert.ok(n >= 3 && n <= 5, 'sesi Jumat/Sabtu dalam 2 minggu');
  assert.equal(ok(await rpc(owner, 'partner_create_sessions', [clubId, today, to, [5, 6], '22:00', 6, 1])), 0); // idempoten
  assert.match((await rpc(other, 'partner_create_sessions', [clubId, today, to, [5], '22:00', 6, 1])).error, /FORBIDDEN/);
  await assert.rejects(owner.query(`update clubs set status = 'published' where id = $1`, [clubId]));
  await owner.query(`update clubs set status = 'pending_review' where id = $1`, [clubId]);
  // belum tayang → pengunjung tidak melihat
  assert.equal((await one(anon, `select count(*)::int n from clubs where id = $1`, [clubId])).n, 0);
  await su.query(`update clubs set status = 'published' where id = $1`, [clubId]);
});

test('Pesanan mitra: terlihat dengan kontak tamu, komisi, dan ringkasan dashboard dari transaksi nyata', async () => {
  const s = await one(su, `select id from club_sessions where club_id = $1 order by session_date limit 1`, [clubId]);
  const t = await one(su, `select id from club_tables where club_id = $1 and code = 'V1'`, [clubId]);
  const cust = await asUser(await createUser(su, 'Tamu'));
  const b = ok(await rpc(cust, 'hold_table', [s.id, t.id, 4, key(), 'Tamu Satu', '+628122222222']));
  const pay = ok(await rpc(cust, 'prepare_payment', [b.booking_id]));
  ok(await rpc(svc, 'process_payment_event', ['xendit', 'evt-' + key(), pay.external_id, 'PAID', pay.amount, '{}', true]));

  const list = ok(await rpc(owner, 'partner_bookings', [partnerId, null, null, null, 30, 0]));
  assert.equal(list.total, 1);
  assert.equal(list.items[0].contact_name, 'Tamu Satu');
  assert.equal(Number(list.items[0].commission), 200000); // 10% dari deposit 2 jt
  const found = ok(await rpc(owner, 'partner_bookings', [partnerId, 'confirmed', 'table_reservation', b.reference, 30, 0]));
  assert.equal(found.total, 1);

  const d = ok(await rpc(owner, 'partner_dashboard', [partnerId]));
  assert.equal(Number(d.month_gross), 2000000);
  assert.equal(Number(d.month_commission), 200000);
  assert.equal(Number(d.unsettled_net), 1800000);
  assert.equal(d.listings.clubs.published, 1);
  const perf = ok(await rpc(owner, 'partner_listing_performance', [partnerId, '2020-01-01', '2100-01-01']));
  assert.equal(perf[0].listing, 'Klub Uji Satu');
  assert.equal(perf[0].confirmed, 1);
});

test('Acara: kategori berkursi + buat kursi; kursi terkunci setelah ada pesanan', async () => {
  const ev = await one(owner, `insert into events (partner_id, slug, title, category, city_id, venue_name, starts_at, ends_at, seating_mode, status)
    values ($1, 'acara-uji-satu', 'Acara Uji Satu', 'konser', 'jakarta', 'Klub Uji Satu', now() + interval '20 days', now() + interval '20 days 4 hours', 'seated', 'draft') returning id`, [partnerId]);
  const cat = await one(owner, `insert into ticket_categories (event_id, name, price, is_seated, quantity_total) values ($1, 'Reguler', 150000, true, 0) returning id`, [ev.id]);
  assert.equal(ok(await rpc(owner, 'partner_generate_seats', [cat.id, 'A', 5, 10])), 50);
  assert.equal((await one(su, `select quantity_total from ticket_categories where id = $1`, [cat.id])).quantity_total, 50);
  assert.match((await rpc(owner, 'partner_generate_seats', [cat.id, 'B; drop', 5, 10])).error, /LAYOUT_INVALID/);
  assert.match((await rpc(other, 'partner_generate_seats', [cat.id, 'B', 5, 10])).error, /FORBIDDEN/);
  await su.query(`update events set status = 'published' where id = $1`, [ev.id]);
  const cust = await asUser(await createUser(su));
  ok(await rpc(cust, 'hold_tickets_by_label', ['acara-uji-satu', '[]', ['A-A1'], key()]));
  assert.match((await rpc(owner, 'partner_generate_seats', [cat.id, 'B', 2, 5])).error, /EVENT_HAS_BOOKINGS/);
});
