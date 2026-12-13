// Uji logika inti Edge Function pembayaran (tanpa jaringan, tanpa kunci).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../functions/_shared/payments-core.ts';

test('Token webhook dibandingkan waktu-konstan & panjang berbeda ditolak', () => {
  assert.equal(core.safeEqual('abc123', 'abc123'), true);
  assert.equal(core.safeEqual('abc123', 'abc124'), false);
  assert.equal(core.safeEqual('abc', 'abc123'), false);
  assert.equal(core.safeEqual('', 'x'), false);
});

test('Provider: xendit butuh kunci; live butuh persetujuan eksplisit', () => {
  assert.equal(core.providerFromEnv({ PAYMENTS_PROVIDER: 'xendit' }), null);
  assert.equal(core.providerFromEnv({ PAYMENTS_PROVIDER: 'xendit', XENDIT_SECRET_KEY: 'xnd_development_x' }), 'xendit');
  assert.equal(core.providerFromEnv({ PAYMENTS_PROVIDER: 'simulator' }), 'simulator');
  assert.equal(core.providerFromEnv({}), null);
  assert.equal(core.xenditMode('xnd_development_abc'), 'sandbox');
  assert.equal(core.xenditMode('xnd_production_abc'), 'live');
  assert.throws(() => core.assertLiveAllowed({ XENDIT_SECRET_KEY: 'xnd_production_abc' }), /LIVE_PAYMENTS_NOT_APPROVED/);
  assert.doesNotThrow(() => core.assertLiveAllowed({ XENDIT_SECRET_KEY: 'xnd_production_abc', PAYMENTS_LIVE_APPROVED: 'yes' }));
  assert.doesNotThrow(() => core.assertLiveAllowed({ XENDIT_SECRET_KEY: 'xnd_development_abc' }));
});

test('Redirect hanya ke situs sendiri (https)', () => {
  const o = ['https://venovia-preview.pages.dev', 'https://venovia-tech.github.io'];
  assert.equal(core.safeRedirect('https://venovia-preview.pages.dev/saya/pesanan.html?id=1', o), 'https://venovia-preview.pages.dev/saya/pesanan.html?id=1');
  assert.equal(core.safeRedirect('https://jahat.example/phish', o), undefined);
  assert.equal(core.safeRedirect('javascript:alert(1)', o), undefined);
  assert.equal(core.safeRedirect('http://venovia-preview.pages.dev/', o), undefined);
});

test('Isi invoice: jumlah dari server, durasi mengikuti batas tahan (5 menit–24 jam)', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  const b = core.invoiceBody({ external_id: 'VNV-1-deposit-abc', amount: 3750000, description: 'VENOVIA VNV-1', expires_at: '2026-12-13T10:10:00Z' }, { email: 'a@b.c', now });
  assert.deepEqual(b, { external_id: 'VNV-1-deposit-abc', amount: 3750000, currency: 'IDR', description: 'VENOVIA VNV-1', invoice_duration: 600, payer_email: 'a@b.c' });
  assert.equal(core.invoiceBody({ external_id: 'x', amount: 1, description: 'd', expires_at: '2026-12-13T10:01:00Z' }, { now }).invoice_duration, 300);
});

test('Normalisasi callback Xendit: invoice PAID/EXPIRED, refund, payload asing', () => {
  const paid = core.normalizeXendit({ id: 'inv_1', external_id: 'VNV-1', status: 'PAID', amount: 100, paid_amount: 100, payment_method: 'BANK_TRANSFER', payment_channel: 'BCA' });
  assert.deepEqual(paid, { kind: 'invoice', event_key: 'invoice:inv_1:PAID', external_id: 'VNV-1', status: 'PAID', amount: 100, method: 'BANK_TRANSFER:BCA' });
  assert.equal(core.normalizeXendit({ id: 'inv_1', external_id: 'VNV-1', status: 'SETTLED', amount: 100 }).status, 'PAID');
  assert.equal(core.normalizeXendit({ id: 'inv_1', external_id: 'VNV-1', status: 'EXPIRED', amount: 100 }).status, 'EXPIRED');
  const rf = core.normalizeXendit({ event: 'refund.succeeded', data: { id: 'rfd_1', reference_id: 'uuid-1' } });
  assert.deepEqual(rf, { kind: 'refund', event_key: 'refund:rfd_1:refund.succeeded', refund_id: 'uuid-1', status: 'completed', provider_ref: 'rfd_1' });
  assert.equal(core.normalizeXendit({ hello: 1 }).kind, 'ignored');
});
