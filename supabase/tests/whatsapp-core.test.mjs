// Uji logika WhatsApp (tanpa jaringan): tanda tangan, verifikasi, bentuk payload Meta, pengiriman.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as wa from '../functions/_shared/whatsapp-core.ts';

const env = { WHATSAPP_ACCESS_TOKEN: 'token-uji', WHATSAPP_PHONE_NUMBER_ID: '111' };
const wrap = (field, value) => ({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '111' }, ...value } }] }] });
const res = (status, body) => async () => new Response(JSON.stringify(body), { status });

test('Tanda tangan: isi asli diterima; diubah, salah kunci, atau kosong ditolak', async () => {
  const raw = '{"a":1}', sig = 'sha256=' + await wa.hmacHex(raw, 'rahasia');
  assert.equal(await wa.verifySignature(raw, sig, 'rahasia'), true);
  assert.equal(await wa.verifySignature(raw + ' ', sig, 'rahasia'), false);
  assert.equal(await wa.verifySignature(raw, sig, 'lain'), false);
  assert.equal(await wa.verifySignature(raw, null, 'rahasia'), false);
  assert.equal(await wa.verifySignature(raw, sig, undefined), false);
  assert.equal(await wa.hmacHex('what do ya want for nothing?', 'Jefe'), '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'); // vektor RFC 4231
});

test('Verifikasi alamat webhook', () => {
  const u = (t) => new URL(`https://x.id/?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=123`);
  assert.equal(wa.verifyChallenge(u('benar'), 'benar'), '123');
  assert.equal(wa.verifyChallenge(u('salah'), 'benar'), null);
  assert.equal(wa.verifyChallenge(u(''), undefined), null);
});

test('Payload: teks, tombol, gambar, tanpa nomor (username), status, dan balasan aplikasi', () => {
  const ev = wa.parseWebhook(wrap('messages', { contacts: [{ profile: { name: 'Budi' }, wa_id: '628111111111' }], messages: [
    { from: '628111111111', id: 'w1', timestamp: '1766700000', type: 'text', text: { body: 'Halo' } },
    { from: '628111111111', id: 'w2', timestamp: '1766700000', type: 'interactive', interactive: { button_reply: { id: 'a', title: 'Ya' } } },
    { from: '628111111111', id: 'w3', timestamp: '1766700000', type: 'image', image: { id: 'm', caption: 'ini' } },
    { from: '628111111111', id: 'w4', timestamp: '1766700000', type: 'reaction', reaction: { emoji: 'x' } }] }), '111');
  assert.deepEqual(ev.map((e) => [e.id, e.type, e.body, e.name]), [['w1', 'text', 'Halo', 'Budi'], ['w2', 'interactive', 'Ya', 'Budi'], ['w3', 'image', 'ini', 'Budi']]);
  assert.equal(ev[0].at, new Date(1766700000000).toISOString());
  const u = wa.parseWebhook(wrap('messages', { contacts: [{ profile: { name: 'Sari' }, user_id: 'ID.9' }], messages: [{ from_user_id: 'ID.9', id: 'w5', timestamp: '1', type: 'text', text: { body: 'Hi' } }] }));
  assert.deepEqual([u[0].phone, u[0].user_id, u[0].name], [null, 'ID.9', 'Sari']);
  const s = wa.parseWebhook(wrap('messages', { statuses: [{ id: 'w6', status: 'failed', errors: [{ code: 131047, title: 'Re-engagement message' }] }] }));
  assert.deepEqual(s, [{ kind: 'status', id: 'w6', status: 'failed', error: '131047 Re-engagement message' }]);
  const e = wa.parseWebhook(wrap('smb_message_echoes', { message_echoes: [{ from: '62800', to: '628111111111', id: 'w7', timestamp: '1', type: 'text', text: { body: 'dari HP' } }, { id: 'w8', to: '628111111111', type: 'revoke' }] }));
  assert.equal(e.length, 1); assert.equal(e[0].kind, 'echo');
});

test('Payload aneh atau nomor lain tidak diproses dan tidak membuat error', () => {
  for (const p of [null, {}, { object: 'page' }, { object: 'whatsapp_business_account', entry: 'x' }, wrap('history', { history: [] }), wrap('messages', { messages: [{ type: 'text' }, null] })]) assert.deepEqual(wa.parseWebhook(p, '111'), []);
  assert.deepEqual(wa.parseWebhook(wrap('messages', { messages: [{ from: '628111111111', id: 'w', type: 'text', text: { body: 'x' } }] }), '222'), []);
});

test('Kirim: berhasil, ditolak, terlalu cepat (diulang), jaringan putus (tidak diulang)', async () => {
  const to = { phone: '628111111111', wa_user_id: null }; let sent;
  const f = async (u, o) => { sent = { u, ...o, body: JSON.parse(o.body) }; return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] })); };
  assert.deepEqual(await wa.sendText(env, to, 'Halo', f), { ok: true, id: 'wamid.1' });
  assert.equal(sent.u, 'https://graph.facebook.com/v26.0/111/messages'); assert.equal(sent.headers.Authorization, 'Bearer token-uji'); assert.equal(sent.body.to, '628111111111');
  assert.equal(wa.textPayload({ phone: null, wa_user_id: 'ID.9' }, 'x').recipient, 'ID.9');
  assert.equal((await wa.sendText(env, to, 'x', res(400, { error: { code: 131047, message: 'lewat 24 jam' } }))).retry, false);
  assert.equal((await wa.sendText(env, to, 'x', res(400, { error: { code: 131056, message: 'cepat' } }))).retry, true);
  assert.equal((await wa.sendText(env, to, 'x', async () => { throw new TypeError('net'); })).retry, false);
  assert.equal((await wa.sendText({}, to, 'x')).ok, false);
});

test('Format teks: markdown menjadi gaya WhatsApp dan dipotong rapi', () => {
  assert.equal(wa.toWhatsApp('## Judul\n**Tebal** [web](https://a.id/x)\n* satu'), '*Judul*\n*Tebal* web: https://a.id/x\n- satu');
  assert.ok(wa.toWhatsApp('a\n'.repeat(5000)).length <= 3901);
});
