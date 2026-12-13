// Uji M7: antrean notifikasi — hanya service_role, aman paralel, coba ulang terbatas.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { admin, asUser, asService, createUser, rpc, closeAll } from './helpers.mjs';

let su, svc, user, uid;
const ok = (r) => { assert.ok(r.ok, r.error); return r.data; };
before(async () => {
  su = await admin(); svc = await asService();
  uid = await createUser(su, 'Penerima'); user = await asUser(uid);
  await su.query(`update notifications set email_status = 'skipped' where email_status in ('queued', 'failed', 'sending')`); // antrean bersih untuk uji
  await su.query(`select public._notify($1, 'booking_confirmed', 'Pesanan terkonfirmasi', 'Halo', 'saya/', null)`, [uid]);
  await su.query(`select public._notify($1, 'booking_expired', 'Pesanan kedaluwarsa', null, 'saya/', null)`, [uid]);
});
after(closeAll);

test('Antrean: pengguna tidak bisa mengambil/menyelesaikan; service_role bisa, tanpa dobel', async () => {
  assert.match((await rpc(user, 'claim_notifications', [10])).error, /permission denied/);
  const [a, b] = await Promise.all([rpc(svc, 'claim_notifications', [1]), rpc(svc, 'claim_notifications', [1])]);
  const ids = [...ok(a), ...ok(b)].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, 'notifikasi tidak boleh diambil dua kali');
  const n = ok(a)[0] || ok(b)[0];
  assert.ok(n.email && n.type);
  ok(await rpc(svc, 'finish_notification', [n.id, 'sent', null, null]));
  const st = (await su.query(`select email_status, email_sent_at from notifications where id = $1`, [n.id])).rows[0];
  assert.equal(st.email_status, 'sent'); assert.ok(st.email_sent_at);
  assert.match((await rpc(user, 'finish_notification', [n.id, 'sent', null, null])).error, /permission denied/);
});

test('Gagal dicoba ulang maks 3 kali; pengguna tetap melihat notifikasi di aplikasi', async () => {
  const id = (await su.query(`select id from notifications where user_id = $1 and type = 'booking_expired'`, [uid])).rows[0].id;
  await su.query(`update notifications set email_status = 'queued', email_attempts = 0 where id = $1`, [id]);
  for (let i = 0; i < 3; i++) {
    const got = ok(await rpc(svc, 'claim_notifications', [50])).filter((x) => x.id === id);
    assert.equal(got.length, 1, 'percobaan ke-' + (i + 1));
    ok(await rpc(svc, 'finish_notification', [id, 'failed', 'uji gagal', null]));
    await su.query(`update notifications set email_claimed_at = now() - interval '1 hour' where id = $1`, [id]);
  }
  assert.equal(ok(await rpc(svc, 'claim_notifications', [50])).filter((x) => x.id === id).length, 0);
  assert.equal((await user.query(`select count(*)::int n from notifications where user_id = auth.uid()`)).rows[0].n, 2);
});
