// Uji VENOVIA AI Operations di database: pesan ganda, giliran AI, ambil alih admin, reservasi, hak akses.
// Semua data DEMO/lokal. Tidak ada WhatsApp, Claude, atau pembayaran sungguhan.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asAnon, asService, asUser, createUser, rpc, key, closeAll } from './helpers.mjs';

let su, svc, svc2, anon, adm, sup, mod, fin, cust, admId, date, seq = 0;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
const one = async (sql, args) => (await su.query(sql, args)).rows[0];
const phone = () => '62899' + String(1000000 + ++seq + Math.floor(Math.random() * 8e6));
const settings = (o) => su.query(`update ai_settings set ${Object.keys(o).map((k, i) => `${k} = $${i + 1}`).join(', ')} where id = 1`, Object.values(o));
const inbound = async (p, body, id = 'wamid.' + key(), type = 'text') => ok(await rpc(svc, 'wa_ingest_message', [id, p, null, 'Tamu Uji', type, body]));
const club = 'velvet-room';

// Pelanggan WhatsApp lengkap dengan akun dan giliran AI yang aktif
async function guest() {
  const p = phone(); const m = await inbound(p, 'Halo');
  const uid = await createUser(su, 'Tamu WA');
  const acc = ok(await rpc(svc, 'wa_account_for', [m.conversation_id]));
  ok(await rpc(svc, 'wa_link_account', [acc.customer_id, uid]));
  const turn = ok(await rpc(svc, 'wa_claim_turn', [m.conversation_id, m.message_id]));
  assert.equal(turn.claimed, true, turn.reason);
  return { p, uid, conv: m.conversation_id, msg: m.message_id, token: turn.token, upto: turn.upto };
}
const tables = async (d = date, g = 2) => ok(await rpc(svc, 'ai_get_available_tables', [club, d, g, null])).tables;
const price = async (code, d = date) => ok(await rpc(svc, 'ai_get_table_pricing', [club, d, code]));
const reserve = (g, code, dep, d = date, client = svc) => rpc(client, 'ai_create_reservation', [g.conv, g.token, club, d, code, 2, 'Tamu WA', dep, null]);

before(async () => {
  su = await admin(); svc = await asService(); svc2 = await asService(); anon = await asAnon();
  const staff = async (role) => { const id = await createUser(su, 'Staf ' + role); await su.query(`insert into staff_roles (user_id, role) values ($1, $2)`, [id, role]); return [await asUser(id), id]; };
  [adm, admId] = await staff('admin'); [sup] = await staff('support'); [mod] = await staff('moderator'); [fin] = await staff('finance');
  cust = await asUser(await createUser(su, 'Pelanggan biasa'));
  date = (await one(`select s.session_date::text d from club_sessions s join clubs c on c.id = s.club_id where c.slug = $1 and s.status = 'open' and s.starts_at > now() + interval '9 days' order by s.session_date limit 1`, [club])).d;
});
after(async () => { await su.query(`delete from app_settings where key = 'payments.simulator_enabled'`); await settings({ mode: 'off', test_numbers: [] }); await closeAll(); });

test('Bawaan: AI mati; mode uji hanya menjawab nomor yang didaftarkan', async () => {
  assert.equal((await one('select mode from ai_settings')).mode, 'off');
  const p = phone(); let m = await inbound(p, 'Halo');
  assert.deepEqual([m.should_reply, m.reason], [false, 'mode_off']);
  await settings({ mode: 'test', test_numbers: [] });
  assert.equal((await inbound(p, 'Halo lagi')).reason, 'not_test_number');
  await settings({ test_numbers: [p] });
  assert.equal((await inbound(p, 'Tes')).should_reply, true);
  await settings({ mode: 'live' });
});

test('Webhook berulang & bersamaan: pesan tersimpan sekali, pelanggan tidak dobel', async () => {
  const p = phone(), id = 'wamid.' + key();
  const args = [id, p, null, 'Budi', 'text', 'Halo'];
  const r = await Promise.all([rpc(svc, 'wa_ingest_message', args), rpc(svc2, 'wa_ingest_message', args)]);
  assert.deepEqual(r.map((x) => ok(x).duplicate).sort(), [false, true]);
  assert.equal((await one('select count(*)::int n from messages where wa_message_id = $1', [id])).n, 1);
  assert.equal((await one('select count(*)::int n from customers where wa_phone = $1', [p])).n, 1);
});

test('Pengirim dengan username (tanpa nomor) lalu nomornya diketahui: tetap satu pelanggan', async () => {
  const uid = 'ID.' + key(), p = phone();
  const a = ok(await rpc(svc, 'wa_ingest_message', ['w' + key(), null, uid, 'Sari', 'text', 'Hi']));
  const b = ok(await rpc(svc, 'wa_ingest_message', ['w' + key(), p, uid, 'Sari', 'text', 'Hi']));
  assert.equal(a.conversation_id, b.conversation_id);
  assert.match((await rpc(svc, 'wa_ingest_message', ['w' + key(), null, null, 'x', 'text', 'Hi'])).error, /SENDER_REQUIRED/);
});

test('Giliran AI: satu proses per percakapan; pesan beruntun dijawab sekali', async () => {
  const p = phone(); const a = await inbound(p, 'Halo'); const b = await inbound(p, 'mau pesan meja');
  assert.equal(ok(await rpc(svc, 'wa_claim_turn', [a.conversation_id, a.message_id])).reason, 'newer_message');
  const r = await Promise.all([rpc(svc, 'wa_claim_turn', [a.conversation_id, b.message_id]), rpc(svc2, 'wa_claim_turn', [a.conversation_id, b.message_id])]);
  const won = r.map(ok).filter((x) => x.claimed); assert.equal(won.length, 1);
  assert.equal(won[0].history.length, 2);
  const rep = ok(await rpc(svc, 'wa_ai_reply', [a.conversation_id, won[0].token, won[0].upto, 'Siap'])); assert.equal(rep.ok, true);
  const c = await inbound(p, 'besok');
  assert.equal(ok(await rpc(svc, 'wa_finish_turn', [a.conversation_id, won[0].token, null])).more, true); // pesan yang datang saat AI berpikir tidak hilang
  assert.equal(ok(await rpc(svc, 'wa_claim_turn', [a.conversation_id, c.message_id])).claimed, true);
});

test('Admin mengambil alih saat AI berpikir: balasan dan reservasi AI ditolak', async () => {
  const g = await guest(); const t = (await tables())[0]; const q = await price(t.table_code);
  ok(await rpc(sup, 'ops_take_over', [g.conv, true]));
  assert.deepEqual(ok(await rpc(svc, 'wa_ai_reply', [g.conv, g.token, g.upto, 'Halo'])), { ok: false, reason: 'taken_over' });
  assert.match((await reserve(g, t.table_code, q.deposit)).error, /TURN_LOST/);
  assert.equal((await inbound(g.p, 'halo?')).reason, 'human');
  ok(await rpc(sup, 'ops_take_over', [g.conv, false]));
  assert.equal(ok(await rpc(svc, 'wa_claim_turn', [g.conv, null])).reason, 'nothing_new'); // pesan lama tidak dijawab ulang
  assert.equal((await inbound(g.p, 'halo AI')).should_reply, true);
  ok(await rpc(sup, 'ops_set_ai_enabled', [g.conv, false]));
  assert.equal((await inbound(g.p, 'halo AI')).reason, 'ai_disabled');
});

test('Coexistence: balasan dari aplikasi WhatsApp Business menjeda AI sementara; ambil alih dashboard tidak kedaluwarsa', async () => {
  const p = phone(); const m = await inbound(p, 'Halo');
  const id = 'wamid.' + key();
  ok(await rpc(svc, 'wa_record_app_reply', [id, p, null, 'text', 'Halo dari HP']));
  assert.equal(ok(await rpc(svc, 'wa_record_app_reply', [id, p, null, 'text', 'Halo dari HP'])).duplicate, true);
  assert.equal((await inbound(p, 'ok')).reason, 'human');
  await su.query(`update conversations set ai_resume_at = now() - interval '1 minute' where id = $1`, [m.conversation_id]);
  assert.equal((await inbound(p, 'lagi')).should_reply, true);
  ok(await rpc(sup, 'ops_take_over', [m.conversation_id, true]));
  ok(await rpc(svc, 'wa_record_app_reply', ['w' + key(), p, null, 'text', 'dari HP lagi']));
  assert.equal((await one('select ai_resume_at from conversations where id = $1', [m.conversation_id])).ai_resume_at, null);
});

test('Status kirim tidak mundur dan status tak dikenal diabaikan', async () => {
  const g = await guest(); const id = 'wamid.' + key();
  const m = ok(await rpc(svc, 'wa_ai_reply', [g.conv, g.token, g.upto, 'Halo'])).message_id;
  ok(await rpc(svc, 'wa_finish_send', [m, id, null, false]));
  assert.equal(ok(await rpc(svc, 'wa_update_status', [id, 'read', null])), 'read');
  assert.equal(ok(await rpc(svc, 'wa_update_status', [id, 'delivered', null])), 'ignored');
  assert.equal(ok(await rpc(svc, 'wa_update_status', ['tidak-ada', 'read', null])), 'unknown_message');
});

test('AI gagal dua kali → diserahkan ke admin + notifikasi staf; batas balasan per jam ditegakkan', async () => {
  const g = await guest();
  assert.equal(ok(await rpc(svc, 'wa_finish_turn', [g.conv, g.token, 'timeout'])).handover, false);
  const t2 = ok(await rpc(svc, 'wa_claim_turn', [g.conv, null]));
  assert.equal(ok(await rpc(svc, 'wa_finish_turn', [g.conv, t2.token, 'timeout'])).handover, true);
  const v = await one('select needs_human, handler from conversations where id = $1', [g.conv]);
  assert.deepEqual(v, { needs_human: true, handler: 'human' });
  assert.equal((await one(`select count(*)::int n from messages where conversation_id = $1 and sender = 'system' and status = 'queued'`, [g.conv])).n, 1); // pelanggan diberi tahu
  assert.ok((await one(`select count(*)::int n from notifications where type = 'wa_handover' and user_id = $1`, [admId])).n >= 1);
  const h = await guest(); await settings({ max_replies_per_hour: 1 });
  ok(await rpc(svc, 'wa_ai_reply', [h.conv, h.token, h.upto, 'Satu'])); ok(await rpc(svc, 'wa_finish_turn', [h.conv, h.token, null]));
  const n = await inbound(h.p, 'lagi');
  assert.equal(ok(await rpc(svc, 'wa_claim_turn', [h.conv, n.message_id])).reason, 'rate_limited');
  await settings({ max_replies_per_hour: 30 });
});

test('Alat AI: data dari database, angka cocok dengan website, kesalahan jelas', async () => {
  const s = ok(await rpc(svc, 'ai_search_venues', ['club', null, 'Jakarta', date, 2, null]));
  assert.ok(s.clubs.items.some((c) => c.slug === club && c.available_tables > 0 && c.is_demo === true));
  assert.equal(ok(await rpc(svc, 'ai_search_venues', [null, null, 'Atlantis', null, null, null])).error, 'CITY_NOT_AVAILABLE');
  const all = ok(await rpc(svc, 'ai_search_venues', [null, null, null, null, null, null]));
  assert.ok(all.clubs.total > 0 && all.venues.total > 0 && all.events.total > 0);
  assert.equal(ok(await rpc(svc, 'ai_get_venue_details', ['club', club])).name.length > 0, true);
  assert.ok(ok(await rpc(svc, 'ai_get_venue_details', ['venue', all.venues.items[0].slug])).spaces.length > 0);
  assert.ok(ok(await rpc(svc, 'ai_get_venue_details', ['event', all.events.items[0].slug])).tickets.length > 0);
  const web = ok(await rpc(anon, 'club_live', [club, date])); const t = (await tables())[0];
  const w = web.tables.find((x) => x.code === t.table_code); const q = await price(t.table_code);
  assert.equal(Number(w.deposit), q.deposit); assert.match(q.deposit_text, /^Rp\d{1,3}(\.\d{3})*$/);
  assert.match((await rpc(svc, 'ai_get_table_pricing', [club, date, 'ZZ99'])).error, /TABLE_NOT_FOUND/);
  assert.match((await rpc(svc, 'ai_get_available_tables', [club, '2020-01-01', 2, null])).error, /CLUB_CLOSED_ON_DATE/);
  assert.match((await rpc(svc, 'ai_get_available_tables', ['tidak-ada', date, 2, null])).error, /NOT_FOUND/);
});

test('Reservasi: harga berubah ditolak, permintaan berulang tidak dobel, meja langsung tertutup di website', async () => {
  const g = await guest(); const t = (await tables())[0]; const q = await price(t.table_code);
  assert.equal(ok(await reserve(g, t.table_code, q.deposit + 1)).error, 'PRICE_CHANGED');
  const a = ok(await reserve(g, t.table_code, q.deposit)); const b = ok(await reserve(g, t.table_code, q.deposit));
  assert.equal(a.is_confirmed, false); assert.match(a.status_text, /BELUM terkonfirmasi/);
  assert.equal(a.reference, b.reference); assert.equal(b.already_existed, true);
  const web = ok(await rpc(anon, 'club_live', [club, date]));
  assert.notEqual(web.tables.find((x) => x.code === t.table_code).status, 'available');
  assert.ok(!(await tables()).some((x) => x.table_code === t.table_code));
  const row = await one('select conversation_id, contact_phone from bookings where reference = $1', [a.reference]);
  assert.deepEqual(row, { conversation_id: g.conv, contact_phone: '+' + g.p });
});

test('Double booking: website vs WhatsApp bersamaan → tepat satu yang berhasil', async () => {
  const sess = ok(await rpc(anon, 'club_live', [club, date])).session.id;
  for (let i = 0; i < 4; i++) {
    const g = await guest(); const t = (await tables())[0]; const q = await price(t.table_code);
    const tid = (await one('select t.id from club_tables t join clubs c on c.id = t.club_id where c.slug = $1 and t.code = $2', [club, t.table_code])).id;
    const web = await asUser(await createUser(su));
    const r = await Promise.all([reserve(g, t.table_code, q.deposit), rpc(web, 'hold_table', [sess, tid, 2, key()])]);
    assert.equal(r.filter((x) => x.ok).length, 1, JSON.stringify(r));
    assert.match(r.find((x) => !x.ok).error, /TABLE_UNAVAILABLE/);
    const n = await one(`select count(*)::int n from inventory_holds where table_id = $1 and session_id = $2 and state in ('active','converted')`, [tid, sess]); assert.equal(n.n, 1);
  }
});

test('Status pesanan: hanya milik nomor ini; booking website tidak membawa penanda percakapan', async () => {
  const g = await guest(), other = await guest(); const t = (await tables())[0]; const q = await price(t.table_code);
  const a = ok(await reserve(g, t.table_code, q.deposit));
  assert.equal(ok(await rpc(svc, 'ai_get_booking_status', [g.conv, null])).bookings[0].reference, a.reference);
  assert.equal(ok(await rpc(svc, 'ai_get_booking_status', [other.conv, a.reference])).bookings.length, 0);
  assert.equal(ok(await rpc(svc, 'ai_check_payment_status', [other.conv, a.reference])).error, 'NOT_FOUND');
  assert.match((await rpc(svc, 'wa_prepare_payment', [other.conv, a.booking_id, 'xendit'])).error, /FORBIDDEN/);
  const sess = ok(await rpc(anon, 'club_live', [club, date])).session.id;
  const free = ok(await rpc(anon, 'club_live', [club, date])).tables.find((x) => x.status === 'available');
  const w = ok(await rpc(await asUser(await createUser(su)), 'hold_table', [sess, free.id, 2, key()]));
  assert.equal((await one('select conversation_id from bookings where id = $1', [w.booking_id])).conversation_id, null);
});

test('Pembayaran sah → konfirmasi otomatis masuk antrean WhatsApp, token QR tidak tersimpan di pesan', async () => {
  const g = await guest(); const t = (await tables())[0]; const q = await price(t.table_code);
  const a = ok(await reserve(g, t.table_code, q.deposit));
  const pay = ok(await rpc(svc, 'wa_prepare_payment', [g.conv, a.booking_id, 'xendit']));
  assert.equal(Number(pay.amount), q.deposit);
  assert.equal(ok(await rpc(svc, 'ai_check_payment_status', [g.conv, a.reference])).is_paid, false);
  assert.equal(ok(await rpc(svc, 'process_payment_event', ['xendit', 'evt-' + key(), pay.external_id, 'PAID', pay.amount, '{}', true])), 'confirmed');
  assert.equal(ok(await rpc(svc, 'ai_check_payment_status', [g.conv, a.reference])).is_paid, true);
  const msg = await one(`select id, body, status from messages where booking_id = $1 and sender = 'system'`, [a.booking_id]);
  assert.equal(msg.status, 'queued'); assert.match(msg.body, /terkonfirmasi/); assert.match(msg.body, new RegExp(a.reference));
  const [x, y] = await Promise.all([rpc(svc, 'wa_claim_outbox', [50]), rpc(svc2, 'wa_claim_outbox', [50])]);
  const mine = [...ok(x), ...ok(y)].filter((i) => Number(i.id) === Number(msg.id));
  assert.equal(mine.length, 1); assert.ok(mine[0].pass_token.length > 20); assert.equal(mine[0].window_open, true);
  assert.ok(!(await one('select body from messages where id = $1', [msg.id])).body.includes(mine[0].pass_token));
});

test('Uji coba dashboard: tanpa WhatsApp, hanya klub DEMO, tidak ikut angka laporan', async () => {
  const p = ok(await rpc(adm, 'ops_playground_send', ['Halo AI', true]));
  const turn = ok(await rpc(svc, 'wa_claim_turn', [p.conversation_id, p.message_id])); assert.equal(turn.channel, 'playground');
  const t = (await tables())[0]; const q = await price(t.table_code);
  await su.query(`select set_config('venovia.trusted', 'on', false)`);
  await su.query(`update clubs set is_demo = false where slug = $1`, [club]);
  const args = { conv: p.conversation_id, token: turn.token };
  assert.match((await reserve(args, t.table_code, q.deposit)).error, /TEST_CHANNEL_REAL_CLUB/);
  await su.query(`update clubs set is_demo = true where slug = $1`, [club]);
  const b = ok(await reserve(args, t.table_code, q.deposit));
  const list = ok(await rpc(adm, 'ops_reservations', ['test', null, b.reference, 10, 0])); assert.equal(list[0].source, 'test');
  assert.ok(!ok(await rpc(adm, 'ops_conversations', ['all', null, 200, 0])).some((c) => c.id === p.conversation_id));
  assert.match((await rpc(sup, 'ops_conversation', [p.conversation_id, null])).error, /FORBIDDEN/); // uji coba milik admin lain
});

test('Hak akses: pelanggan & pengunjung tidak bisa membaca chat atau memanggil fungsi server', async () => {
  for (const tb of ['customers', 'conversations', 'messages', 'ai_logs', 'ai_settings']) {
    await assert.rejects(anon.query(`select * from ${tb}`), /permission denied/);
    assert.equal((await cust.query(`select * from ${tb}`)).rows.length, 0, tb);
    assert.equal((await mod.query(`select * from ${tb}`)).rows.length, 0, tb + ' moderator');
    await assert.rejects(adm.query(`delete from ${tb}`), /permission denied/); // admin pun lewat fungsi
  }
  const fns = (await su.query(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname ~ '^(ai_|wa_|_ai_|_wa_)' or p.proname in ('_act_as', '_handover', '_club_session', '_need_staff'))`)).rows;
  assert.ok(fns.length > 25);
  for (const { f } of fns) for (const role of ['anon', 'authenticated']) {
    assert.equal((await one(`select has_function_privilege($1, $2, 'execute') x`, [role, f])).x, false, `${role} → ${f}`);
  }
  for (const [fn, a] of [['ops_overview', [7]], ['ops_conversations', ['all', null, 5, 0]], ['ops_ai_logs', [null, null, false, null, 5]], ['ops_customers', [null, 5, 0]], ['ops_listing', ['club']], ['ops_reservations', ['all', null, null, 5, 0]], ['ops_settings', []], ['ops_playground_send', ['x', false]]]) {
    assert.match((await rpc(cust, fn, a)).error, /FORBIDDEN/, fn); assert.match((await rpc(anon, fn, a)).error, /permission denied/, fn);
  }
  assert.match((await rpc(mod, 'ops_conversations', ['all', null, 5, 0])).error, /FORBIDDEN/);
  assert.match((await rpc(sup, 'ops_save_settings', [{ mode: 'live' }])).error, /FORBIDDEN/);
});

test('Dashboard: percakapan, balasan admin, jendela 24 jam, pelanggan, laporan', async () => {
  const g = await guest();
  const c = ok(await rpc(sup, 'ops_conversations', ['all', g.p, 10, 0])); assert.equal(c.length, 1); assert.equal(c[0].window_open, true);
  const r = ok(await rpc(sup, 'ops_prepare_reply', [g.conv, 'Halo, saya admin'])); assert.equal(r.phone, g.p);
  const d = ok(await rpc(sup, 'ops_conversation', [g.conv, null]));
  assert.equal(d.conversation.handler, 'human'); assert.equal(d.messages.at(-1).sender, 'admin'); assert.equal(d.conversation.unread_count, 0);
  await su.query(`update conversations set last_inbound_at = now() - interval '25 hours' where id = $1`, [g.conv]);
  assert.match((await rpc(sup, 'ops_prepare_reply', [g.conv, 'telat'])).error, /WINDOW_CLOSED/);
  ok(await rpc(sup, 'ops_update_customer', [d.customer.id, 'VIP', true]));
  assert.equal((await inbound(g.p, 'x')).reason, 'blocked');
  assert.equal(ok(await rpc(sup, 'ops_customers', [g.p, 10, 0]))[0].notes, 'VIP');
  const o = ok(await rpc(fin, 'ops_overview', [7])); assert.equal(o.daily.length, 7);
  assert.equal(o.daily.reduce((s, x) => s + x.in, 0), Number(o.messages_in)); assert.ok(o.reservations_confirmed >= 1);
  ok(await rpc(svc, 'ai_log', [{ conversation_id: g.conv, kind: 'tool', tool_name: 'search_venues', ok: false, error: 'X', cost_usd: 0.01 }]));
  assert.equal(ok(await rpc(sup, 'ops_ai_logs', ['tool', g.conv, true, null, 10])).length, 1);
});

test('Ubah harga: tercatat di audit, langsung berlaku, kolom terlarang ditolak', async () => {
  const cl = ok(await rpc(mod, 'ops_listing', ['club'])).find((x) => x.slug === club);
  const t = ok(await rpc(mod, 'ops_club_tables', [cl.id, date])).tables.find((x) => x.status === 'available');
  const before = await price(t.code);
  ok(await rpc(mod, 'ops_update', ['table', t.id, { deposit_amount: t.deposit_amount + 100000 }]));
  assert.ok((await price(t.code)).deposit > before.deposit);
  assert.ok((await one(`select count(*)::int n from audit_logs where action = 'ops_update' and entity_id = $1`, [t.id])).n >= 1);
  ok(await rpc(mod, 'ops_update', ['table', t.id, { deposit_amount: t.deposit_amount }]));
  ok(await rpc(mod, 'ops_update', ['club', cl.id, { address: cl.address, dress_code: cl.dress_code }]));
  assert.match((await rpc(mod, 'ops_update', ['club', cl.id, { status: 'published' }])).error, /FIELD_NOT_ALLOWED/);
  assert.match((await rpc(mod, 'ops_update', ['club', cl.id, { partner_id: null }])).error, /FIELD_NOT_ALLOWED/);
  assert.equal((await rpc(mod, 'ops_update', ['table', t.id, { deposit_amount: -5 }])).ok, false);
  assert.match((await rpc(sup, 'ops_update', ['table', t.id, { deposit_amount: 1 }])).error, /FORBIDDEN/);
  const v = ok(await rpc(mod, 'ops_listing', ['venue']))[0]; const sp = v.spaces[0];
  ok(await rpc(mod, 'ops_update', ['space', sp.id, { min_hours: sp.min_hours }]));
  assert.equal((await one('select price_from from venues where id = $1', [v.id])).price_from, String(v.price_from));
});

test('Meja ditutup admin tidak ditawarkan; meja berpesanan tidak bisa ditutup; perpanjang waktu tahan', async () => {
  const cl = ok(await rpc(mod, 'ops_listing', ['club'])).find((x) => x.slug === club);
  const s = ok(await rpc(mod, 'ops_club_tables', [cl.id, date])); const t = s.tables.find((x) => x.status === 'available');
  ok(await rpc(sup, 'ops_block_table', [t.id, s.session.id, true, 'Perbaikan']));
  assert.equal((await price(t.code)).available, false);
  ok(await rpc(sup, 'ops_block_table', [t.id, s.session.id, false, null]));
  const g = await guest(); const b = ok(await reserve(g, t.code, (await price(t.code)).deposit));
  assert.match((await rpc(sup, 'ops_block_table', [t.id, s.session.id, true, null])).error, /TABLE_HAS_BOOKING/);
  const until = new Date(ok(await rpc(sup, 'ops_extend_hold', [b.booking_id, 120]))); assert.ok(until - Date.now() > 115 * 60e3);
  assert.match((await rpc(sup, 'ops_extend_hold', [b.booking_id, 9999])).error, /MINUTES_INVALID/);
  await su.query(`update bookings set hold_expires_at = now() - interval '1 minute' where id = $1`, [b.booking_id]);
  assert.match((await rpc(sup, 'ops_extend_hold', [b.booking_id, 60])).error, /INVALID_STATE/);
});

test('Pengaturan AI: nomor dirapikan, nilai salah ditolak', async () => {
  const s = ok(await rpc(adm, 'ops_settings', []));
  ok(await rpc(adm, 'ops_save_settings', [{ ...s, mode: 'test', test_numbers: ['0812-3456-7890', '+62 812 3456 7890'] }]));
  assert.deepEqual(ok(await rpc(adm, 'ops_settings', [])).test_numbers, ['6281234567890']);
  assert.match((await rpc(adm, 'ops_save_settings', [{ ...s, test_numbers: ['12'] }])).error, /NUMBER_INVALID/);
  assert.equal((await rpc(adm, 'ops_save_settings', [{ ...s, model: 'gpt-x' }])).ok, false);
});
