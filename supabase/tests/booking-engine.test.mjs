// Uji mesin booking VENOVIA terhadap PostgreSQL sungguhan (bukan mock).
// Fokus: rebutan bersamaan, idempotensi, harga server, kedaluwarsa, pembayaran, QR, dan RLS.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asService, asUser, createUser, createUsers, rpc, key, closeAll } from './helpers.mjs';

let su, ctx = {};
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];

before(async () => {
  su = await admin();
  // Klub: sesi malam ini dibuat "sedang berlangsung" agar check-in bisa diuji kapan pun tes dijalankan
  ctx.club = await one(su, `select id, partner_id from clubs where slug = 'obsidian-club'`);
  ctx.session = await one(su, `select id from club_sessions where club_id = $1 order by session_date limit 1`, [ctx.club.id]);
  await su.query(`update club_sessions set starts_at = now() + interval '30 minutes', ends_at = now() + interval '7 hours' where id = $1`, [ctx.session.id]);
  ctx.table = await one(su, `select id, code, min_spend, deposit_amount, capacity from club_tables where club_id = $1 and code = 'V1'`, [ctx.club.id]);
  ctx.event = await one(su, `select id, partner_id from events where slug = 'bayu-jazz-evening'`);
  ctx.seat = await one(su, `select s.id, c.price from seats s join ticket_categories c on c.id = s.category_id where s.event_id = $1 order by section, row_label, seat_number limit 1`, [ctx.event.id]);
  ctx.space = await one(su, `select s.id, v.partner_id from venue_spaces s join venues v on v.id = s.venue_id where v.slug = 'aurelia-grand-ballroom'`);
  // Staf mitra klub & mitra lain
  ctx.clubStaff = await createUser(su, 'Staf Klub');
  await su.query(`insert into partner_members values ($1, $2, 'manager')`, [ctx.club.partner_id, ctx.clubStaff]);
  ctx.otherStaff = await createUser(su, 'Staf Venue Lain');
  await su.query(`insert into partner_members values ($1, $2, 'manager')`, [ctx.space.partner_id, ctx.otherStaff]);
});
after(closeAll);

test('20 pelanggan berebut meja yang sama secara bersamaan → hanya 1 yang berhasil', async () => {
  const users = await createUsers(su, 20);
  const clients = await Promise.all(users.map(asUser));
  const res = await Promise.all(clients.map((c) => rpc(c, 'hold_table', [ctx.session.id, ctx.table.id, 4, key()])));
  const wins = res.filter((r) => r.ok);
  assert.equal(wins.length, 1, JSON.stringify(res.filter((r) => !r.ok).map((r) => r.error).slice(0, 3)));
  assert.ok(res.filter((r) => !r.ok).every((r) => /TABLE_UNAVAILABLE/.test(r.error)));
  ctx.tableWinner = { user: users[res.findIndex((r) => r.ok)], booking: wins[0].data };
  const avail = await su.query(`select status from get_table_availability($1) where table_id = $2`, [ctx.session.id, ctx.table.id]);
  assert.equal(avail.rows[0].status, 'held');
});

test('Harga dihitung server: deposit & min. spend dari database, bukan dari browser', async () => {
  const b = ctx.tableWinner.booking;
  assert.equal(Number(b.amount_due_now), Number(ctx.table.deposit_amount));
  assert.equal(Number(b.min_spend), Number(ctx.table.min_spend));
});

test('Idempotensi: klik ganda (5 permintaan paralel, kunci sama) → 1 booking', async () => {
  const u = await createUser(su);
  const clients = await Promise.all(Array.from({ length: 5 }, () => asUser(u)));
  const k = key();
  const t2 = await one(su, `select id from club_tables where club_id = $1 and code = 'V2'`, [ctx.club.id]);
  const res = await Promise.all(clients.map((c) => rpc(c, 'hold_table', [ctx.session.id, t2.id, 2, k])));
  assert.ok(res.every((r) => r.ok), JSON.stringify(res));
  assert.equal(new Set(res.map((r) => r.data.booking_id)).size, 1);
  const n = await one(su, `select count(*)::int n from bookings where customer_id = $1`, [u]);
  assert.equal(n.n, 1);
});

test('Jumlah tamu melebihi kapasitas meja ditolak', async () => {
  const u = await createUser(su);
  const c = await asUser(u);
  const t3 = await one(su, `select id from club_tables where club_id = $1 and code = 'V3'`, [ctx.club.id]);
  const r = await rpc(c, 'hold_table', [ctx.session.id, t3.id, 99, key()]);
  assert.equal(r.ok, false);
  assert.match(r.error, /GUEST_COUNT_INVALID/);
});

test('Hold kedaluwarsa dilepas otomatis → meja bisa dipesan orang lain', async () => {
  const t = await one(su, `select id from club_tables where club_id = $1 and code = 'V4'`, [ctx.club.id]);
  const a = await asUser(await createUser(su));
  const first = await rpc(a, 'hold_table', [ctx.session.id, t.id, 2, key()]);
  assert.ok(first.ok);
  await su.query(`update inventory_holds set expires_at = now() - interval '1 second' where booking_id = $1`, [first.data.booking_id]);
  await su.query(`update bookings set hold_expires_at = now() - interval '1 second' where id = $1`, [first.data.booking_id]);
  const b = await asUser(await createUser(su));
  const second = await rpc(b, 'hold_table', [ctx.session.id, t.id, 2, key()]);
  assert.ok(second.ok, second.error);
  const old = await one(su, `select status from bookings where id = $1`, [first.data.booking_id]);
  assert.equal(old.status, 'expired');
});

test('Anti-penimbunan: maks. 3 hold aktif per pelanggan', async () => {
  const u = await createUser(su);
  const c = await asUser(u);
  const tables = (await su.query(`select id from club_tables where club_id = $1 and code like 'R%' order by code`, [ctx.club.id])).rows;
  const res = [];
  for (const t of tables) res.push(await rpc(c, 'hold_table', [ctx.session.id, t.id, 2, key()]));
  assert.equal(res.filter((r) => r.ok).length, 3);
  assert.match(res[3].error, /TOO_MANY_ACTIVE_HOLDS/);
});

test('15 pelanggan berebut kursi bernomor yang sama → hanya 1 yang berhasil', async () => {
  const users = await createUsers(su, 15);
  const clients = await Promise.all(users.map(asUser));
  const res = await Promise.all(clients.map((c) => rpc(c, 'hold_tickets', [ctx.event.id, '[]', [ctx.seat.id], key()])));
  assert.equal(res.filter((r) => r.ok).length, 1);
  assert.ok(res.filter((r) => !r.ok).every((r) => /SEAT_UNAVAILABLE/.test(r.error)), JSON.stringify(res.filter((r) => !r.ok).map((r) => r.error)));
  const w = res.find((r) => r.ok);
  assert.equal(Number(w.data.amount_due_now), Number(ctx.seat.price));
  ctx.seatWinner = { user: users[res.indexOf(w)], booking: w.data };
});

test('Tiket tanpa kursi: kuota 5, 12 pembeli bersamaan → tepat 5 terjual, tidak oversell', async () => {
  const cat = await one(su, `insert into ticket_categories (event_id, name, price, quantity_total, max_per_order) values ($1, 'Uji kuota kecil', 100000, 5, 2) returning id`, [ctx.event.id]);
  const clients = await Promise.all((await createUsers(su, 12)).map(asUser));
  const res = await Promise.all(clients.map((c) => rpc(c, 'hold_tickets', [ctx.event.id, JSON.stringify([{ category_id: cat.id, quantity: 1 }]), [], key()])));
  assert.equal(res.filter((r) => r.ok).length, 5);
  assert.ok(res.filter((r) => !r.ok).every((r) => /SOLD_OUT/.test(r.error)));
  const c2 = await one(su, `select quantity_allocated from ticket_categories where id = $1`, [cat.id]);
  assert.equal(c2.quantity_allocated, 5);
  ctx.smallCat = cat.id;
});

test('Pelanggan tidak bisa mengubah kuota/inventaris atau membuat booking langsung', async () => {
  const c = await asUser(await createUser(su));
  await assert.rejects(c.query(`insert into bookings (reference, customer_id, partner_id, pillar, idempotency_key, event_id) values ('VNV-AAAAAAAA', auth.uid(), $1, 'event_ticket', 'xxxxxxxxxx', $2)`, [ctx.event.partner_id, ctx.event.id]));
  const r = await c.query(`update ticket_categories set quantity_allocated = 0 where id = $1`, [ctx.smallCat]);
  assert.equal(r.rowCount, 0); // RLS: bukan mitra → tidak ada baris yang bisa diubah
  await assert.rejects(c.query(`update inventory_holds set state = 'released'`));
});

test('Pembayaran: hanya webhook terverifikasi (service role) yang membuat booking lunas', async () => {
  const owner = await asUser(ctx.tableWinner.user);
  const stranger = await asUser(await createUser(su));
  const bid = ctx.tableWinner.booking.booking_id;

  assert.match((await rpc(stranger, 'prepare_payment', [bid])).error, /FORBIDDEN/);
  const pay = await rpc(owner, 'prepare_payment', [bid]);
  assert.ok(pay.ok, pay.error);
  assert.equal(Number(pay.data.amount), Number(ctx.table.deposit_amount));
  // pelanggan tidak bisa memanggil pemroses webhook
  const forged = await rpc(owner, 'process_payment_event', ['xendit', 'evt-forged', pay.data.external_id, 'PAID', pay.data.amount, '{}', true]);
  assert.equal(forged.ok, false);
  assert.match(forged.error, /permission denied/);

  const svc = await asService();
  const bad = await rpc(svc, 'process_payment_event', ['xendit', 'evt-badsig', pay.data.external_id, 'PAID', pay.data.amount, '{}', false]);
  assert.equal(bad.data, 'rejected_signature');
  const wrong = await rpc(svc, 'process_payment_event', ['xendit', 'evt-wrongamt', pay.data.external_id, 'PAID', 1000, '{}', true]);
  assert.equal(wrong.data, 'amount_mismatch');
  assert.equal((await one(su, `select status from bookings where id = $1`, [bid])).status, 'awaiting_payment');

  const okRes = await rpc(svc, 'process_payment_event', ['xendit', 'evt-ok-1', pay.data.external_id, 'PAID', pay.data.amount, '{}', true]);
  assert.equal(okRes.data, 'confirmed');
  const dup = await rpc(svc, 'process_payment_event', ['xendit', 'evt-ok-1', pay.data.external_id, 'PAID', pay.data.amount, '{}', true]);
  assert.equal(dup.data, 'duplicate');

  const b = await one(su, `select status, amount_paid from bookings where id = $1`, [bid]);
  assert.equal(b.status, 'confirmed');
  assert.equal(Number(b.amount_paid), Number(ctx.table.deposit_amount));
  const com = await one(su, `select amount, status from commissions where booking_id = $1`, [bid]);
  assert.equal(Number(com.amount), Math.floor(Number(ctx.table.deposit_amount) * 0.1));
  assert.equal(com.status, 'pending');
  const avail = await su.query(`select status from get_table_availability($1) where table_id = $2`, [ctx.session.id, ctx.table.id]);
  assert.equal(avail.rows[0].status, 'reserved');
});

test('QR: token acak, hanya pemilik yang bisa membaca; check-in sekali, palsu ditolak', async () => {
  const bid = ctx.tableWinner.booking.booking_id;
  const owner = await asUser(ctx.tableWinner.user);
  const stranger = await asUser(await createUser(su));
  const mine = await owner.query(`select s.token from ticket_secrets s join tickets t on t.id = s.ticket_id where t.booking_id = $1`, [bid]);
  assert.equal(mine.rowCount, 1);
  assert.ok(mine.rows[0].token.length >= 40);
  const theirs = await stranger.query(`select s.token from ticket_secrets s join tickets t on t.id = s.ticket_id where t.booking_id = $1`, [bid]);
  assert.equal(theirs.rowCount, 0);
  const token = mine.rows[0].token;

  assert.match((await rpc(owner, 'check_in', [token, null])).error, /FORBIDDEN/); // pelanggan bukan staf
  const other = await asUser(ctx.otherStaff);
  assert.equal((await rpc(other, 'check_in', [token, null])).data.result, 'wrong_venue');
  const staff = await asUser(ctx.clubStaff);
  assert.equal((await rpc(staff, 'check_in', ['palsu-' + bid, null])).data.result, 'invalid');
  assert.equal((await rpc(staff, 'check_in', [token, 'pintu-1'])).data.result, 'ok');
  assert.equal((await rpc(staff, 'check_in', [token, 'pintu-1'])).data.result, 'already_used');
  const com = await one(su, `select status from commissions where booking_id = $1`, [bid]);
  assert.equal(com.status, 'earned'); // komisi meja diakui saat tamu datang
});

test('RLS: pelanggan & mitra hanya melihat datanya sendiri', async () => {
  const bid = ctx.tableWinner.booking.booking_id;
  const stranger = await asUser(await createUser(su));
  assert.equal((await stranger.query(`select 1 from bookings where id = $1`, [bid])).rowCount, 0);
  assert.equal((await stranger.query(`select 1 from payments where booking_id = $1`, [bid])).rowCount, 0);
  const owner = await asUser(ctx.tableWinner.user);
  assert.equal((await owner.query(`select 1 from bookings where id = $1`, [bid])).rowCount, 1);
  const clubStaff = await asUser(ctx.clubStaff);
  assert.equal((await clubStaff.query(`select 1 from bookings where id = $1`, [bid])).rowCount, 1);
  const otherStaff = await asUser(ctx.otherStaff);
  assert.equal((await otherStaff.query(`select 1 from bookings where id = $1`, [bid])).rowCount, 0);
  assert.equal((await otherStaff.query(`select 1 from commissions where booking_id = $1`, [bid])).rowCount, 0);
  assert.equal((await owner.query(`select 1 from audit_logs`)).rowCount, 0);
  const anon = await asAnon();
  assert.equal((await anon.query(`select 1 from bookings`)).rowCount, 0);
  assert.ok((await anon.query(`select 1 from venues where status = 'published'`)).rowCount > 0);
  assert.equal((await anon.query(`select 1 from partners`)).rowCount, 0); // data sensitif mitra tidak publik
  assert.ok((await anon.query(`select * from public_partners()`)).rowCount > 0);
});

test('Mitra tidak bisa menayangkan listing sendiri atau mengedit listing mitra lain', async () => {
  const staff = await asUser(ctx.clubStaff);
  assert.equal((await staff.query(`update clubs set status = 'draft' where id = $1`, [ctx.club.id])).rowCount, 1);
  await assert.rejects(staff.query(`update clubs set status = 'published' where id = $1`, [ctx.club.id]), /tim VENOVIA/);
  await assert.rejects(staff.query(`update clubs set rating_avg = 5 where id = $1`, [ctx.club.id]), /Rating/);
  await assert.rejects(staff.query(`update clubs set is_featured = not is_featured where id = $1`, [ctx.club.id]), /admin/);
  const r = await staff.query(`update venues set name = 'Dibajak' where partner_id = $1`, [ctx.space.partner_id]);
  assert.equal(r.rowCount, 0);
  await assert.rejects(staff.query(`update partners set status = 'suspended' where id = $1`, [ctx.club.partner_id]), /admin VENOVIA/);
  // admin bisa
  const adminId = await createUser(su, 'Admin');
  await su.query(`insert into staff_roles (user_id, role) values ($1, 'admin')`, [adminId]);
  const adm = await asUser(adminId);
  assert.ok((await rpc(adm, 'admin_set_listing_status', ['club', ctx.club.id, 'published', 'ok'])).ok);
  assert.ok((await adm.query(`select 1 from audit_logs where entity = 'clubs'`)).rowCount > 0);
});

test('Sewa venue: permintaan bentrok, hanya satu yang bisa disetujui mitra', async () => {
  const start = new Date(Date.now() + 40 * 86400e3); start.setUTCHours(2, 0, 0, 0);
  const end = new Date(start.getTime() + 10 * 3600e3);
  const a = await asUser(await createUser(su));
  const b = await asUser(await createUser(su));
  const ra = await rpc(a, 'request_venue_booking', [ctx.space.id, start, end, 300, key()]);
  const rb = await rpc(b, 'request_venue_booking', [ctx.space.id, new Date(start.getTime() + 3600e3), end, 300, key()]);
  assert.ok(ra.ok && rb.ok, ra.error || rb.error);
  assert.equal(ra.data.status, 'pending');
  assert.ok(Number(ra.data.subtotal) > 0 && Number(ra.data.amount_due_now) === Math.ceil(Number(ra.data.subtotal) * 0.3));

  const customerTry = await rpc(a, 'partner_respond_venue_request', [ra.data.booking_id, true, null, 48]);
  assert.match(customerTry.error, /FORBIDDEN/);
  // dua manajer menyetujui bersamaan
  const m1 = await asUser(ctx.otherStaff);
  const m2 = await asUser(ctx.otherStaff);
  const res = await Promise.all([
    rpc(m1, 'partner_respond_venue_request', [ra.data.booking_id, true, 'ok', 48]),
    rpc(m2, 'partner_respond_venue_request', [rb.data.booking_id, true, 'ok', 48]),
  ]);
  assert.equal(res.filter((r) => r.ok).length, 1, JSON.stringify(res));
  assert.match(res.find((r) => !r.ok).error, /SPACE_UNAVAILABLE/);
  // permintaan baru di tanggal yang sama langsung ditolak
  const c = await asUser(await createUser(su));
  const rc = await rpc(c, 'request_venue_booking', [ctx.space.id, start, end, 100, key()]);
  assert.match(rc.error, /SPACE_UNAVAILABLE/);
});

test('Pembatalan melepas kursi; pembayaran terlambat → refund otomatis, bukan konfirmasi', async () => {
  const owner = await asUser(ctx.seatWinner.user);
  const bid = ctx.seatWinner.booking.booking_id;
  const pay = await rpc(owner, 'prepare_payment', [bid]);
  assert.ok(pay.ok);
  assert.ok((await rpc(owner, 'cancel_booking', [bid, 'Berubah rencana'])).ok);
  const seat = await su.query(`select status from get_seat_availability($1) where seat_id = $2`, [ctx.event.id, ctx.seat.id]);
  assert.equal(seat.rows[0].status, 'available');
  // uang datang setelah batal
  const svc = await asService();
  const late = await rpc(svc, 'process_payment_event', ['xendit', 'evt-late-1', pay.data.external_id, 'PAID', pay.data.amount, '{}', true]);
  assert.equal(late.data, 'late_payment_refund');
  const rf = await one(su, `select status, amount from refunds where booking_id = $1`, [bid]);
  assert.equal(rf.status, 'approved');
  assert.equal(Number(rf.amount), Number(pay.data.amount));
  assert.equal((await one(su, `select status from bookings where id = $1`, [bid])).status, 'cancelled');
  // kursi bisa dibeli orang lain lagi
  const next = await asUser(await createUser(su));
  assert.ok((await rpc(next, 'hold_tickets', [ctx.event.id, '[]', [ctx.seat.id], key()])).ok);
});

test('Tanpa login tidak bisa memesan', async () => {
  const anon = await asAnon();
  const r = await rpc(anon, 'hold_table', [ctx.session.id, ctx.table.id, 2, key()]);
  assert.equal(r.ok, false);
  assert.match(r.error, /permission denied/);
});

test('Stres: 5 putaran persetujuan sewa bersamaan untuk jadwal bentrok → selalu tepat 1, tanpa deadlock', async () => {
  for (let round = 0; round < 5; round++) {
    const start = new Date(Date.now() + (60 + round) * 86400e3); start.setUTCHours(1, 0, 0, 0);
    const end = new Date(start.getTime() + 8 * 3600e3);
    const reqs = [];
    for (let i = 0; i < 4; i++) {
      const c = await asUser(await createUser(su));
      const r = await rpc(c, 'request_venue_booking', [ctx.space.id, new Date(start.getTime() + i * 1800e3), end, 100, key()]);
      assert.ok(r.ok, r.error);
      reqs.push(r.data.booking_id);
      await c.end();
    }
    const managers = await Promise.all(reqs.map(() => asUser(ctx.otherStaff)));
    const res = await Promise.all(reqs.map((id, i) => rpc(managers[i], 'partner_respond_venue_request', [id, true, null, 48])));
    assert.equal(res.filter((r) => r.ok).length, 1, JSON.stringify(res.map((r) => r.error)));
    assert.ok(res.filter((r) => !r.ok).every((r) => /SPACE_UNAVAILABLE/.test(r.error)), JSON.stringify(res.map((r) => r.error)));
    await Promise.all(managers.map((m) => m.end()));
  }
});
