// Uji M5b: detail listing publik dari database — hanya tayang untuk pengunjung; pemilik bisa pratinjau draf.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, createUser, rpc, closeAll } from './helpers.mjs';

let su, anon, owner, other, pid, eid;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];

before(async () => {
  su = await admin(); anon = await asAnon();
  await su.query(`select set_config('venovia.trusted', 'on', false)`);
  const oid = await createUser(su, 'Pemilik Venue'); owner = await asUser(oid);
  other = await asUser(await createUser(su, 'Orang Lain'));
  pid = ok(await rpc(owner, 'register_partner', ['venue_owner', 'Gedung Uji', 'gedung-uji-pl', 'g@uji.id', '+628133333333', 'bandung']));
  await su.query(`update partners set status = 'verified' where id = $1`, [pid]);
});
after(async () => {
  await su.query(`update venues set status = 'archived' where partner_id = $1`, [pid]);
  await su.query(`update events set status = 'archived' where partner_id = $1`, [pid]);
  await closeAll();
});

test('Venue: draf hanya terlihat pemilik; setelah tayang data lengkap (ruang, paket aktif) untuk publik', async () => {
  const vid = (await one(owner, `insert into venues (partner_id, slug, name, category, city_id, area, amenities) values ($1, 'gedung-uji-pl', 'Gedung Uji', 'ballroom', 'bandung', 'Dago', '{AC,Parkir}') returning id`, [pid])).id;
  const sid = (await one(owner, `insert into venue_spaces (venue_id, name, capacity_seated, capacity_standing, price_per_hour, min_hours) values ($1, 'Aula', 300, 500, 2000000, 4) returning id`, [vid])).id;
  await owner.query(`insert into venue_packages (space_id, name, price, unit, is_active) values ($1, 'Paket A', 10000000, 'per_event', true), ($1, 'Paket lama', 1, 'per_event', false)`, [sid]);
  assert.equal(ok(await rpc(anon, 'public_listing', ['venue', 'gedung-uji-pl'])), null);
  assert.equal(ok(await rpc(other, 'public_listing', ['venue', 'gedung-uji-pl'])), null);
  const draft = ok(await rpc(owner, 'public_listing', ['venue', 'gedung-uji-pl']));
  assert.equal(draft.status, 'draft');
  await su.query(`update venues set status = 'published' where id = $1`, [vid]);
  const pub = ok(await rpc(anon, 'public_listing', ['venue', 'gedung-uji-pl']));
  assert.equal(pub.city_name, 'Bandung');
  assert.equal(pub.partner_name, 'Gedung Uji');
  assert.equal(pub.spaces.length, 1);
  assert.deepEqual(pub.spaces[0].packages.map((p) => p.name), ['Paket A']);
  assert.ok(!('partner_id' in pub) && !('email' in pub), 'tidak membocorkan data internal');
});

test('Acara: kategori + ringkasan seksi kursi (baris × kolom) dari kursi yang dibuat mitra', async () => {
  eid = (await one(owner, `insert into events (partner_id, slug, title, category, city_id, venue_name, starts_at, ends_at, seating_mode)
    values ($1, 'konser-uji-pl', 'Konser Uji', 'konser', 'bandung', 'Gedung Uji', now() + interval '20 days', now() + interval '20 days 3 hours', 'mixed') returning id`, [pid])).id;
  const cat = (await one(owner, `insert into ticket_categories (event_id, name, price, quantity_total, is_seated) values ($1, 'VIP', 500000, 0, true) returning id`, [eid])).id;
  await owner.query(`insert into ticket_categories (event_id, name, price, quantity_total) values ($1, 'Festival', 200000, 300)`, [eid]);
  assert.equal(ok(await rpc(owner, 'partner_generate_seats', [cat, 'A', 3, 8])), 24);
  await su.query(`update events set status = 'published' where id = $1`, [eid]);
  const ev = ok(await rpc(anon, 'public_listing', ['event', 'konser-uji-pl']));
  const vip = ev.categories.find((c) => c.name === 'VIP');
  assert.deepEqual(vip.sections, [{ section: 'A', rows: 3, cols: 8 }]);
  assert.equal(ev.categories.find((c) => c.name === 'Festival').sections.length, 0);
  assert.equal(ok(await rpc(anon, 'public_listing', ['event', 'tidak-ada'])), null);
  assert.equal(ok(await rpc(anon, 'public_listing', ['lain', 'konser-uji-pl'])), null);
});
