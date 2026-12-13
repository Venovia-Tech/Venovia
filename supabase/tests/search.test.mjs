// Uji fungsi pencarian & akun (M2) terhadap PostgreSQL + data demo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, createUser, rpc, key, closeAll } from './helpers.mjs';

let su, anon;
before(async () => { su = await admin(); anon = await asAnon(); });
after(closeAll);

const search = async (c, fn, args) => {
  const r = await rpc(c, fn, args);
  assert.ok(r.ok, r.error);
  return r.data;
};

test('Venue: tanpa filter mengembalikan semua venue tayang, dengan total & paginasi', async () => {
  const all = await search(anon, 'search_venues', []);
  assert.equal(all.total, 12);
  const page = await search(anon, 'search_venues', [null, null, null, null, null, null, null, null, 'recommended', 5, 5]);
  assert.equal(page.items.length, 5);
  assert.equal(page.total, 12);
  assert.ok(all.items.every((v) => v.slug && v.city_name && v.cover_url));
});

test('Venue: kata kunci, kota, jenis, kapasitas, harga, urutan', async () => {
  const q = await search(anon, 'search_venues', ['aurelia']);
  assert.deepEqual(q.items.map((v) => v.slug), ['aurelia-grand-ballroom']);
  const bdg = await search(anon, 'search_venues', [null, 'bandung']);
  assert.ok(bdg.total > 0 && bdg.items.every((v) => v.city_id === 'bandung'));
  const wed = await search(anon, 'search_venues', [null, null, 'wedding']);
  assert.ok(wed.items.every((v) => v.category === 'wedding'));
  const big = await search(anon, 'search_venues', [null, null, null, null, 10000]);
  assert.ok(big.items.every((v) => v.cap_max >= 10000));
  const cheap = await search(anon, 'search_venues', [null, null, null, null, null, null, 20000000, null, 'price']);
  assert.ok(cheap.items.length > 0 && cheap.items.every((v) => v.price_from <= 20000000));
  const prices = cheap.items.map((v) => Number(v.price_from));
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const inj = await search(anon, 'search_venues', ["%' or 1=1 --"]);
  assert.equal(inj.total, 0);
});

test('Venue: filter tanggal mengecualikan ruang yang sudah terpesan', async () => {
  const space = (await su.query(`select s.id from venue_spaces s join venues v on v.id = s.venue_id where v.slug = 'lumen-art-space'`)).rows[0];
  const day = new Date(Date.now() + 50 * 86400e3).toISOString().slice(0, 10);
  const before1 = await search(anon, 'search_venues', ['lumen', null, null, null, null, null, null, day]);
  assert.equal(before1.total, 1);
  await su.query(`insert into venue_space_blocks (space_id, period, reason) values ($1, tstzrange(($2::date)::timestamp at time zone 'Asia/Jakarta', ($2::date + 1)::timestamp at time zone 'Asia/Jakarta'), 'uji')`, [space.id, day]);
  const after1 = await search(anon, 'search_venues', ['lumen', null, null, null, null, null, null, day]);
  assert.equal(after1.total, 0);
});

test('Klub: hanya klub dengan meja yang benar-benar tersedia di tanggal itu', async () => {
  const today = (await su.query(`select (now() at time zone 'Asia/Jakarta')::date + 1 d`)).rows[0].d.toISOString().slice(0, 10);
  const all = await search(anon, 'search_clubs', [null, null, null, today]);
  assert.equal(all.total, 8);
  const obs = all.items.find((c) => c.slug === 'obsidian-club');
  assert.ok(obs.fit_count > 0 && obs.session_id);
  // anggaran sangat kecil → tidak ada meja yang cocok
  const none = await search(anon, 'search_clubs', [null, null, null, today, null, 1000]);
  assert.equal(none.total, 0);
  // pesan satu meja → jumlah meja cocok berkurang 1
  const t = (await su.query(`select id from club_tables where club_id = (select id from clubs where slug = 'obsidian-club') order by code limit 1`)).rows[0];
  const u = await asUser(await createUser(su));
  assert.ok((await rpc(u, 'hold_table', [obs.session_id, t.id, 2, key()])).ok);
  const after1 = await search(anon, 'search_clubs', ['obsidian', null, null, today]);
  assert.equal(after1.items[0].fit_count, obs.fit_count - 1);
});

test('Acara: hanya acara mendatang, filter kategori/kota/rentang tanggal, harga termurah', async () => {
  const all = await search(anon, 'search_events', []);
  assert.equal(all.total, 12);
  const dates = all.items.map((e) => e.starts_at);
  assert.deepEqual(dates, [...dates].sort());
  const konser = await search(anon, 'search_events', [null, null, 'konser']);
  assert.ok(konser.total > 0 && konser.items.every((e) => e.category === 'konser'));
  const today = new Date().toISOString().slice(0, 10);
  const week = new Date(Date.now() + 7 * 86400e3).toISOString().slice(0, 10);
  const soon = await search(anon, 'search_events', [null, null, null, today, week]);
  assert.ok(soon.items.every((e) => e.local_date <= week));
  const neon = await search(anon, 'search_events', ['neon']);
  assert.equal(Number(neon.items[0].min_price), 950000);
  await su.query(`update events set status = 'draft' where slug = 'neon-tide-tour'`);
  assert.equal((await search(anon, 'search_events', ['neon'])).total, 0); // draft tidak tampil
});

test('Akun: pesanan & favorit hanya milik sendiri; favorit butuh login', async () => {
  const a = await createUser(su), b = await createUser(su);
  const ca = await asUser(a), cb = await asUser(b);
  assert.equal((await rpc(ca, 'toggle_favorite', ['venue', 'aurelia-grand-ballroom'])).data, true);
  assert.equal((await rpc(ca, 'my_favorites')).data.length, 1);
  assert.equal((await rpc(cb, 'my_favorites')).data.length, 0);
  assert.equal((await rpc(ca, 'toggle_favorite', ['venue', 'aurelia-grand-ballroom'])).data, false);
  assert.match((await rpc(anon, 'toggle_favorite', ['venue', 'aurelia-grand-ballroom'])).error, /permission denied/);
  const ev = (await su.query(`select id from events where slug = 'garuda-derby'`)).rows[0];
  const cat = (await su.query(`select id from ticket_categories where event_id = $1 and not is_seated limit 1`, [ev.id])).rows[0];
  const seat = (await su.query(`select id from seats where event_id = $1 limit 1`, [ev.id])).rows[0];
  const h = await rpc(ca, 'hold_tickets', [ev.id, cat ? JSON.stringify([{ category_id: cat.id, quantity: 1 }]) : '[]', cat ? [] : [seat.id], key()]);
  assert.ok(h.ok, h.error);
  const mine = (await rpc(ca, 'my_bookings')).data;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].slug, 'garuda-derby');
  assert.equal((await rpc(cb, 'my_bookings')).data.length, 0);
});
