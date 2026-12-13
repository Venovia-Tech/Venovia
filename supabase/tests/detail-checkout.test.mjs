// Uji M3: data detail berbasis slug, tahan tiket per label kursi, detail pesanan & QR hanya milik sendiri.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, asService, createUser, rpc, key, closeAll } from './helpers.mjs';

let su, anon;
before(async () => { su = await admin(); anon = await asAnon(); });
after(closeAll);
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];

test('club_live: meja + status per tanggal, sesi tutup bila tidak ada jadwal', async () => {
  const today = (await one(su, `select (now() at time zone 'Asia/Jakarta')::date + 3 d`)).d;
  const c = ok(await rpc(anon, 'club_live', ['obsidian-club', today]));
  assert.ok(c.session?.id && c.session.open);
  assert.ok(c.tables.length > 5 && c.tables.every((t) => t.status === 'available' && t.deposit > 0));
  const far = ok(await rpc(anon, 'club_live', ['obsidian-club', '2099-01-01']));
  assert.equal(far.session, null);
  assert.ok(far.tables.every((t) => t.status === 'unavailable'));
  assert.equal(ok(await rpc(anon, 'club_live', ['tidak-ada', today])), null);

  // setelah ditahan, meja tampil "held" untuk orang lain
  const u = await asUser(await createUser(su));
  const t = c.tables[0];
  ok(await rpc(u, 'hold_table', [c.session.id, t.id, 2, key()]));
  const after = ok(await rpc(anon, 'club_live', ['obsidian-club', today]));
  assert.equal(after.tables.find((x) => x.id === t.id).status, 'held');
});

test('event_live + hold_tickets_by_label: kursi per label, kursi terambil terlihat, label palsu ditolak', async () => {
  const ev = await one(su, `select e.slug from events e where exists (select 1 from seats s where s.event_id = e.id) and e.starts_at > now() order by e.starts_at limit 1`);
  const live = ok(await rpc(anon, 'event_live', [ev.slug]));
  assert.ok(live.on_sale && live.categories.length > 0);
  const seat = await one(su, `select s.section || '-' || s.row_label || s.seat_number lbl, c.name from seats s join ticket_categories c on c.id = s.category_id join events e on e.id = s.event_id where e.slug = $1 limit 1`, [ev.slug]);

  assert.match((await rpc(anon, 'hold_tickets_by_label', [ev.slug, '[]', [seat.lbl], key()])).error, /AUTH_REQUIRED|permission denied/);
  const u = await asUser(await createUser(su));
  const b = ok(await rpc(u, 'hold_tickets_by_label', [ev.slug, '[]', [seat.lbl], key(), 'Tamu', '081234567890']));
  assert.equal(b.status, 'held');
  assert.ok(ok(await rpc(anon, 'event_live', [ev.slug])).taken.includes(seat.lbl));

  const u2 = await asUser(await createUser(su));
  assert.match((await rpc(u2, 'hold_tickets_by_label', [ev.slug, '[]', [seat.lbl], key()])).error, /SEAT_UNAVAILABLE/);
  assert.match((await rpc(u2, 'hold_tickets_by_label', [ev.slug, '[]', ['ZZ-Z99'], key()])).error, /SEAT_NOT_FOUND/);
  assert.match((await rpc(u2, 'hold_tickets_by_label', [ev.slug, JSON.stringify([{ name: 'Kategori Palsu', quantity: 1 }]), [], key()])).error, /CATEGORY_NOT_FOUND/);
});

test('Tiket tanpa kursi (GA) per nama kategori', async () => {
  const ga = await one(su, `select e.slug, c.name from ticket_categories c join events e on e.id = c.event_id where not c.is_seated and e.starts_at > now() order by e.starts_at limit 1`);
  const u = await asUser(await createUser(su));
  const b = ok(await rpc(u, 'hold_tickets_by_label', [ga.slug, JSON.stringify([{ name: ga.name, quantity: 2 }]), [], key()]));
  assert.equal(b.status, 'held');
  assert.ok(Number(b.subtotal) > 0);
});

test('venue_live: ruang, paket, jadwal sibuk', async () => {
  const v = ok(await rpc(anon, 'venue_live', ['aurelia-grand-ballroom']));
  assert.ok(v.space?.id && v.packages.length > 0 && Array.isArray(v.busy));
  const q = ok(await rpc(anon, 'quote_venue', [v.space.id, '2027-03-01T03:00:00Z', '2027-03-01T13:00:00Z', v.packages[0].id, 100]));
  assert.ok(Number(q.subtotal) > 0 && Number(q.deposit) > 0);
});

test('Detail pesanan & QR: hanya pemilik; token QR muncul setelah lunas (webhook)', async () => {
  const today = (await one(su, `select (now() at time zone 'Asia/Jakarta')::date + 2 d`)).d;
  const c = ok(await rpc(anon, 'club_live', ['obsidian-club', today]));
  const t = c.tables.find((x) => x.status === 'available');
  const uid = await createUser(su);
  const u = await asUser(uid);
  const b = ok(await rpc(u, 'hold_table', [c.session.id, t.id, 2, key(), 'Pemilik', '08123456789']));

  const d = ok(await rpc(u, 'my_booking_detail', [b.booking_id]));
  assert.equal(d.reference, b.reference);
  assert.equal(d.title, 'Obsidian Club');
  assert.ok(d.items.length === 1 && d.passes.length === 0);

  const stranger = await asUser(await createUser(su));
  assert.match((await rpc(stranger, 'my_booking_detail', [b.booking_id])).error, /NOT_FOUND/);
  assert.match((await rpc(anon, 'my_booking_detail', [b.booking_id])).error, /AUTH_REQUIRED|permission denied/);

  const pay = ok(await rpc(u, 'prepare_payment', [b.booking_id]));
  const svc = await asService();
  assert.equal(ok(await rpc(svc, 'process_payment_event', ['xendit', 'evt-m3-' + key(), pay.external_id, 'PAID', pay.amount, '{}', true])), 'confirmed');

  const paid = ok(await rpc(u, 'my_booking_detail', [b.booking_id]));
  assert.equal(paid.status, 'confirmed');
  assert.equal(paid.passes.length, 1);
  assert.ok(paid.passes[0].token && paid.passes[0].token.length >= 40);
  const passes = ok(await rpc(u, 'my_passes', []));
  assert.ok(passes.some((p) => p.token === paid.passes[0].token));
  assert.equal(ok(await rpc(stranger, 'my_passes', [])).length, 0);
  // token mentah tidak tersimpan di tabel tickets (hanya hash)
  const raw = await one(su, `select count(*)::int n from tickets where token_hash = extensions.digest($1, 'sha256')`, [paid.passes[0].token]);
  assert.equal(raw.n, 1);
});
