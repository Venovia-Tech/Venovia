// Uji M6: konsol admin — peran staf ditegakkan di server, moderasi listing, penangguhan mitra, audit.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, createUser, rpc, closeAll } from './helpers.mjs';

let su, anon, adm, mod, fin, sup, cust, owner, pid, vid;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];
const staff = async (role) => { const id = await createUser(su, 'Staf ' + role); await su.query(`insert into staff_roles (user_id, role) values ($1, $2)`, [id, role]); return asUser(id); };

before(async () => {
  su = await admin(); anon = await asAnon();
  adm = await staff('admin'); mod = await staff('moderator'); fin = await staff('finance'); sup = await staff('support');
  cust = await asUser(await createUser(su, 'Pelanggan'));
  owner = await asUser(await createUser(su, 'Pemilik'));
  pid = ok(await rpc(owner, 'register_partner', ['venue_owner', 'Gedung Admin Uji', 'gedung-admin-uji', 'ga@uji.id', '+628144444444', 'jakarta']));
  vid = (await one(owner, `insert into venues (partner_id, slug, name, category, city_id) values ($1, 'gedung-admin-uji', 'Gedung Admin Uji', 'ballroom', 'jakarta') returning id`, [pid])).id;
});
after(async () => {
  await su.query(`select set_config('venovia.trusted', 'on', false)`);
  await su.query(`update venues set status = 'archived' where partner_id = $1`, [pid]);
  await closeAll();
});

test('Akses: pelanggan & pengunjung ditolak; tiap peran hanya bagiannya', async () => {
  for (const fn of ['admin_overview', 'admin_listings', 'admin_customers']) {
    assert.match((await rpc(cust, fn, [])).error, /FORBIDDEN/, fn + ' pelanggan');
    assert.match((await rpc(anon, fn, [])).error, /permission denied|FORBIDDEN/, fn + ' anon');
  }
  assert.deepEqual(ok(await rpc(mod, 'my_staff_roles', [])), ['moderator']);
  assert.deepEqual(ok(await rpc(cust, 'my_staff_roles', [])), []);
  ok(await rpc(fin, 'admin_overview', []));
  assert.match((await rpc(fin, 'admin_listings', [])).error, /FORBIDDEN/); // keuangan tidak memoderasi listing
  assert.match((await rpc(mod, 'admin_customers', [])).error, /FORBIDDEN/); // moderator tidak melihat data pelanggan
  const cs = ok(await rpc(sup, 'admin_customers', ['Pelanggan', 10, 0]));
  assert.ok(cs.length >= 1 && 'email' in cs[0]);
  assert.equal(ok(await rpc(mod, 'admin_commission_rules', [])), null);
  assert.ok(ok(await rpc(fin, 'admin_commission_rules', [])).some((r) => r.pillar === 'event_ticket' && r.rate_bps === 500 && r.current));
});

test('Listing: tidak bisa ditayangkan sebelum mitra terverifikasi; tolak wajib alasan; audit + notifikasi', async () => {
  await owner.query(`update venues set status = 'pending_review' where id = $1`, [vid]).catch(() => {}); // belum terverifikasi → ditolak trigger
  assert.match((await rpc(mod, 'admin_set_listing_status', ['venue', vid, 'published', null])).error, /PARTNER_NOT_VERIFIED/);
  await owner.query(`update partners set legal_name = 'PT Gedung', email = 'ga@uji.id' where id = $1`, [pid]);
  await owner.query(`insert into partner_documents (partner_id, doc_type, storage_path, uploaded_by) values ($1, 'nib', $2, auth.uid())`, [pid, pid + '/nib.pdf']);
  ok(await rpc(owner, 'submit_partner_verification', [pid]));
  const list = ok(await rpc(mod, 'admin_partners', ['submitted', 'Gedung Admin', 20, 0]));
  assert.equal(list.items[0].docs_pending, 1);
  ok(await rpc(mod, 'admin_review_partner', [pid, true, 'OK']));
  assert.match((await rpc(mod, 'admin_set_listing_status', ['venue', vid, 'rejected', ''])).error, /REASON_REQUIRED/);
  ok(await rpc(mod, 'admin_set_listing_status', ['venue', vid, 'published', 'Foto sesuai']));
  const l = ok(await rpc(mod, 'admin_listings', ['published', 'venue', 'Gedung Admin', 10, 0]));
  assert.equal(l[0].partner, 'Gedung Admin Uji');
  assert.ok((await one(su, `select count(*)::int n from audit_logs where action = 'listing_status' and entity_id = $1`, [vid])).n >= 1);
  assert.ok((await one(su, `select count(*)::int n from notifications where type = 'listing_published' and link like 'mitra/%'`)).n >= 1);
  assert.match((await rpc(mod, 'admin_feature_listing', ['venue', vid, true])).error, /FORBIDDEN/);
  ok(await rpc(adm, 'admin_feature_listing', ['venue', vid, true]));
});

test('Penangguhan mitra: hanya admin, wajib alasan, listing tayang turun dari publik', async () => {
  assert.match((await rpc(mod, 'admin_suspend_partner', [pid, true, 'Keluhan'])).error, /FORBIDDEN/);
  assert.match((await rpc(adm, 'admin_suspend_partner', [pid, true, ''])).error, /REASON_REQUIRED/);
  ok(await rpc(adm, 'admin_suspend_partner', [pid, true, 'Banyak keluhan tamu']));
  assert.equal((await one(anon, `select count(*)::int n from venues where id = $1`, [vid])).n, 0);
  ok(await rpc(adm, 'admin_suspend_partner', [pid, false, 'Sudah diperbaiki']));
  assert.equal((await one(su, `select status from partners where id = $1`, [pid])).status, 'verified');
});

test('Komisi: tarif khusus mitra tidak terlihat mitra lain; konten beranda tercatat di audit', async () => {
  ok(await rpc(fin, 'admin_set_commission_rule', ['venue_rental', pid, 'booking_total', 400, 5000000, null, 'Tarif khusus uji']));
  assert.equal((await one(cust, `select count(*)::int n from commission_rules where partner_id = $1`, [pid])).n, 0);
  assert.equal((await one(owner, `select count(*)::int n from commission_rules where partner_id = $1`, [pid])).n, 1);
  await adm.query(`insert into site_content (key, value) values ('home.hero_uji', '{"title":"Halo"}') on conflict (key) do update set value = excluded.value`);
  assert.ok((await one(su, `select count(*)::int n from audit_logs where entity = 'site_content' and entity_id = 'home.hero_uji'`)).n >= 1);
  await assert.rejects(cust.query(`insert into site_content (key, value) values ('home.x', '{}')`));
});

test('Ulasan & bantuan: moderasi tercatat; staf membalas tiket', async () => {
  const req = (await one(cust, `insert into support_requests (user_id, category, subject) values (auth.uid(), 'payment', 'Pembayaran belum masuk') returning id`)).id;
  const rows = ok(await rpc(sup, 'admin_support_requests', ['open', 20]));
  assert.ok(rows.some((r) => r.id === req && r.email));
  await sup.query(`insert into support_messages (request_id, author_id, is_staff, body) values ($1, auth.uid(), true, 'Sedang kami cek')`, [req]);
  await sup.query(`update support_requests set status = 'waiting_customer' where id = $1`, [req]);
  assert.equal((await one(cust, `select count(*)::int n from support_messages where request_id = $1 and is_staff`, [req])).n, 1);
  assert.match((await rpc(sup, 'admin_moderate_review', ['00000000-0000-4000-8000-000000000000', 'hidden', null])).error, /FORBIDDEN/);
  assert.match((await rpc(mod, 'admin_moderate_review', ['00000000-0000-4000-8000-000000000000', 'hidden', null])).error, /NOT_FOUND/);
});
