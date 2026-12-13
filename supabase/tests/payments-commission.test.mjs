// Uji M4: komisi dinamis (keputusan bisnis 13 Des 2026), simulator pembayaran, refund, settlement, rekonsiliasi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asUser, asService, createUser, rpc, key, closeAll } from './helpers.mjs';

let su, anon, svc, adminC, financeC, plainC;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (sql, args) => (await su.query(sql, args)).rows[0];

before(async () => {
  su = await admin(); anon = await asAnon(); svc = await asService();
  const a = await createUser(su, 'Admin'); await su.query(`insert into staff_roles (user_id, role) values ($1, 'admin')`, [a]);
  const f = await createUser(su, 'Keuangan'); await su.query(`insert into staff_roles (user_id, role) values ($1, 'finance')`, [f]);
  adminC = await asUser(a); financeC = await asUser(f); plainC = await asUser(await createUser(su));
});
after(closeAll);

async function payViaWebhook(user, bookingId, provider = 'xendit') {
  const pay = ok(await rpc(user, 'prepare_payment', [bookingId, provider]));
  return ok(await rpc(svc, 'process_payment_event', [provider, 'evt-' + key(), pay.external_id, 'PAID', pay.amount, '{}', true]));
}
async function holdTable(dayOffset, tableIdx = 0) {
  const d = (await one(`select (now() at time zone 'Asia/Jakarta')::date + $1::int d`, [dayOffset])).d;
  const c = ok(await rpc(anon, 'club_live', ['velvet-room', d]));
  const t = c.tables.filter((x) => x.status === 'available')[tableIdx];
  const uid = await createUser(su); const u = await asUser(uid);
  const b = ok(await rpc(u, 'hold_table', [c.session.id, t.id, 2, key()]));
  return { u, uid, b, t };
}

test('Meja: komisi 10% dari deposit yang dibayar, BUKAN dari min. spend', async () => {
  const { u, b, t } = await holdTable(4);
  assert.equal(await payViaWebhook(u, b.booking_id), 'confirmed');
  const c = await one(`select c.*, bk.min_spend from commissions c join bookings bk on bk.id = c.booking_id where booking_id = $1`, [b.booking_id]);
  assert.equal(Number(c.base_amount), Number(t.deposit));
  assert.equal(Number(c.amount), Math.floor(Number(t.deposit) * 0.10));
  assert.ok(Number(c.min_spend) > Number(c.base_amount), 'min. spend harus lebih besar dari deposit (sanity)');
  assert.equal(c.rate_bps, 1000);
});

test('Tiket: komisi 5% dari harga tiket terjual', async () => {
  const ga = await one(`select e.slug, c.name, c.price from ticket_categories c join events e on e.id = c.event_id where not c.is_seated and e.starts_at > now() order by e.starts_at limit 1`);
  const u = await asUser(await createUser(su));
  const b = ok(await rpc(u, 'hold_tickets_by_label', [ga.slug, JSON.stringify([{ name: ga.name, quantity: 3 }]), [], key()]));
  assert.equal(await payViaWebhook(u, b.booking_id), 'confirmed');
  const c = await one(`select * from commissions where booking_id = $1`, [b.booking_id]);
  assert.equal(Number(c.base_amount), Number(ga.price) * 3);
  assert.equal(Number(c.amount), Math.floor(Number(ga.price) * 3 * 0.05));
  assert.equal(c.rate_bps, 500);
});

test('Venue: 5% dari nilai sewa dengan batas Rp5 jt (aturan lama tetap)', async () => {
  const r = await one(`select rate_bps, cap_amount, basis from commission_rules where pillar = 'venue_rental' and partner_id is null and active_until is null`);
  assert.equal(r.rate_bps, 500); assert.equal(Number(r.cap_amount), 5000000); assert.equal(r.basis, 'booking_total');
});

test('Aturan komisi: hanya admin/keuangan; aturan baru per mitra tidak mengubah transaksi lama', async () => {
  const first = await holdTable(5);
  await payViaWebhook(first.u, first.b.booking_id);
  const before = await one(`select amount, rate_bps, partner_id from commissions where booking_id = $1`, [first.b.booking_id]);

  assert.match((await rpc(plainC, 'admin_set_commission_rule', ['table_reservation', before.partner_id, 'deposit', 800, null, null, 'x'])).error, /FORBIDDEN/);
  assert.match((await rpc(financeC, 'admin_set_commission_rule', ['table_reservation', before.partner_id, 'deposit', 800, null, '2020-01-01', 'x'])).error, /BACKDATE/);
  ok(await rpc(financeC, 'admin_set_commission_rule', ['table_reservation', before.partner_id, 'deposit', 800, null, null, 'Kesepakatan khusus mitra']));

  const after1 = await one(`select amount, rate_bps from commissions where booking_id = $1`, [first.b.booking_id]);
  assert.deepEqual(after1, { amount: before.amount, rate_bps: before.rate_bps });

  const second = await holdTable(5, 1);
  await payViaWebhook(second.u, second.b.booking_id);
  const c2 = await one(`select amount, base_amount, rate_bps from commissions where booking_id = $1`, [second.b.booking_id]);
  assert.equal(c2.rate_bps, 800);
  // aturan baru lagi menutup aturan mitra sebelumnya; riwayat tetap ada
  ok(await rpc(adminC, 'admin_set_commission_rule', ['table_reservation', before.partner_id, 'deposit', 900, null, null, 'Revisi']));
  const hist = (await su.query(`select rate_bps, active_until from commission_rules where pillar = 'table_reservation' and partner_id = $1 order by created_at`, [before.partner_id])).rows;
  assert.equal(hist.length, 2);
  assert.ok(hist[0].active_until && !hist[1].active_until);
});

test('Komisi per transaksi bisa disesuaikan admin dan tercatat riwayatnya', async () => {
  const { u, b } = await holdTable(6);
  await payViaWebhook(u, b.booking_id);
  assert.match((await rpc(plainC, 'admin_override_commission', [b.booking_id, 500, null, 'promo pembukaan'])).error, /FORBIDDEN/);
  const r = ok(await rpc(adminC, 'admin_override_commission', [b.booking_id, 500, null, 'Promo pembukaan mitra']));
  const c = await one(`select amount, base_amount, rate_bps from commissions where booking_id = $1`, [b.booking_id]);
  assert.equal(c.rate_bps, 500);
  assert.equal(Number(c.amount), Math.floor(Number(c.base_amount) * 0.05));
  assert.equal(Number(r.amount), Number(c.amount));
  const adj = await one(`select * from commission_adjustments where commission_id = $1`, [r.commission_id]);
  assert.equal(adj.new_rate_bps, 500);
  await assert.rejects(adminC.query(`delete from commission_adjustments`));
});

test('Simulator pembayaran: ditolak kecuali diaktifkan (khusus staging)', async () => {
  const { u, b } = await holdTable(7);
  assert.match((await rpc(u, 'prepare_payment', [b.booking_id, 'simulator'])).error, /PROVIDER_DISABLED/);
  await su.query(`insert into app_settings (key, value) values ('payments.simulator_enabled', 'true') on conflict (key) do update set value = 'true'`);
  assert.equal(await payViaWebhook(u, b.booking_id, 'simulator'), 'confirmed');
  await su.query(`delete from app_settings where key = 'payments.simulator_enabled'`);
  // pelanggan tidak bisa menyalakan simulator sendiri
  await assert.rejects(u.query(`insert into app_settings (key, value) values ('payments.simulator_enabled', 'true')`));
});

test('Refund: batal → diputuskan keuangan → dicatat server → booking refunded, komisi batal', async () => {
  const { u, b } = await holdTable(8);
  await payViaWebhook(u, b.booking_id);
  ok(await rpc(u, 'cancel_booking', [b.booking_id, 'Berhalangan hadir']));
  const rf = await one(`select id, status, amount from refunds where booking_id = $1`, [b.booking_id]);
  assert.equal(rf.status, 'requested');
  assert.match((await rpc(u, 'admin_decide_refund', [rf.id, true, null, null])).error, /FORBIDDEN/);
  ok(await rpc(financeC, 'admin_decide_refund', [rf.id, true, null, 'Sesuai kebijakan']));
  assert.match((await rpc(u, 'record_refund_result', [rf.id, 'completed', null])).error, /permission denied/);
  assert.equal(ok(await rpc(svc, 'record_refund_result', [rf.id, 'completed', 'rfd-123'])), 'completed');
  assert.equal(ok(await rpc(svc, 'record_refund_result', [rf.id, 'completed', 'rfd-123'])), 'already_completed');
  const bk = await one(`select status, amount_paid, amount_refunded from bookings where id = $1`, [b.booking_id]);
  assert.equal(bk.status, 'refunded');
  assert.equal(Number(bk.amount_refunded), Number(bk.amount_paid));
  assert.equal((await one(`select status from commissions where booking_id = $1`, [b.booking_id])).status, 'void');
});

test('Settlement: hanya komisi earned (setelah check-in), satu booking sekali, alur status ketat', async () => {
  const { u, b } = await holdTable(9);
  await payViaWebhook(u, b.booking_id);
  const bk = await one(`select partner_id from bookings where id = $1`, [b.booking_id]);
  const today = (await one(`select (now() at time zone 'Asia/Jakarta')::date d`)).d;
  // belum check-in → komisi pending → tidak masuk settlement
  await rpc(financeC, 'admin_generate_payouts', [today, today]);
  assert.equal((await one(`select count(*)::int n from payout_items where booking_id = $1`, [b.booking_id])).n, 0);
  await su.query(`update commissions set status = 'earned', earned_at = now() where booking_id = $1`, [b.booking_id]);
  assert.match((await rpc(plainC, 'admin_generate_payouts', [today, today])).error, /FORBIDDEN/);
  assert.ok(ok(await rpc(financeC, 'admin_generate_payouts', [today, today])) >= 1);
  const p = await one(`select p.* from payouts p join payout_items i on i.payout_id = p.id where i.booking_id = $1`, [b.booking_id]);
  assert.equal(p.partner_id, bk.partner_id);
  assert.equal(Number(p.net_amount), Number(p.gross_amount) - Number(p.commission_amount));
  // generate ulang tidak menggandakan
  await rpc(financeC, 'admin_generate_payouts', [today, today]);
  assert.equal((await one(`select count(*)::int n from payout_items where booking_id = $1`, [b.booking_id])).n, 1);
  // komisi yang sudah disettle terkunci
  assert.match((await rpc(adminC, 'admin_override_commission', [b.booking_id, 100, null, 'coba ubah'])).error, /COMMISSION_LOCKED/);
  assert.match((await rpc(financeC, 'admin_update_payout', [p.id, 'paid', null])).error, /INVALID_TRANSITION/);
  ok(await rpc(financeC, 'admin_update_payout', [p.id, 'approved', null]));
  assert.equal(ok(await rpc(financeC, 'admin_update_payout', [p.id, 'paid', 'TRF-001'])).status, 'paid');
  // mitra melihat settlement miliknya, mitra lain tidak
  const staff = await createUser(su); await su.query(`insert into partner_members values ($1, $2, 'manager')`, [bk.partner_id, staff]);
  const sc = await asUser(staff);
  assert.equal((await sc.query(`select count(*)::int n from payouts where id = $1`, [p.id])).rows[0].n, 1);
  assert.equal((await plainC.query(`select count(*)::int n from payouts where id = $1`, [p.id])).rows[0].n, 0);
  const rep = ok(await rpc(sc, 'commission_report', ['2020-01-01', '2100-01-01', bk.partner_id]));
  assert.ok(rep.some((x) => x.pillar === 'table_reservation'));
  assert.match((await rpc(sc, 'commission_report', ['2020-01-01', '2100-01-01', null])).error, /FORBIDDEN/);
});

test('Rekonsiliasi: total lunas & event bermasalah terlihat oleh keuangan saja', async () => {
  await rpc(svc, 'process_payment_event', ['xendit', 'evt-' + key(), 'tidak-ada', 'PAID', 1000, '{}', true]);
  const r = ok(await rpc(financeC, 'admin_reconciliation', ['2020-01-01', '2100-01-01']));
  assert.ok(Number(r.paid_total) > 0 && r.paid_count > 0);
  assert.ok(r.rejected_events.some((e) => e.result === 'unknown_payment'));
  assert.equal(r.booking_mismatches.length, 0);
  assert.match((await rpc(plainC, 'admin_reconciliation', ['2020-01-01', '2100-01-01'])).error, /FORBIDDEN/);
});

test('Pembayaran pending kedaluwarsa ditandai expired', async () => {
  const { u, b } = await holdTable(10);
  const pay = ok(await rpc(u, 'prepare_payment', [b.booking_id, 'xendit']));
  await su.query(`update payments set expires_at = now() - interval '1 hour' where id = $1`, [pay.payment_id]);
  assert.ok(ok(await rpc(svc, 'expire_stale_payments', [])) >= 1);
  assert.equal((await one(`select status from payments where id = $1`, [pay.payment_id])).status, 'expired');
});
