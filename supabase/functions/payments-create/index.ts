// POST { booking_id, success_url, failure_url } dengan JWT pelanggan.
// Jumlah & booking diverifikasi DATABASE (prepare_payment); frontend tidak pernah menentukan harga.
import { env, cors, json, userClient, serviceClient, xendit } from '../_shared/supabase.ts';
import { providerFromEnv, assertLiveAllowed, safeRedirect, originsFromEnv, invoiceBody } from '../_shared/payments-core.ts';

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405, h);
  try {
    const provider = providerFromEnv(env);
    if (!provider) return json({ error: 'PAYMENTS_DISABLED' }, 503, h);
    if (provider === 'xendit') assertLiveAllowed(env);
    const { booking_id, success_url, failure_url } = await req.json();
    if (typeof booking_id !== 'string') return json({ error: 'BAD_REQUEST' }, 400, h);

    const user = userClient(req);
    const { data: auth } = await user.auth.getUser();
    if (!auth?.user) return json({ error: 'AUTH_REQUIRED' }, 401, h);

    const { data: pay, error } = await user.rpc('prepare_payment', { p_booking_id: booking_id, p_provider: provider });
    if (error) return json({ error: (error.message.match(/[A-Z_]{4,}/) || ['NOT_PAYABLE'])[0] }, 409, h);
    if (pay.checkout_url) return json({ checkout_url: pay.checkout_url, payment_id: pay.payment_id }, 200, h);

    const origins = originsFromEnv(env);
    const success = safeRedirect(success_url, origins), failure = safeRedirect(failure_url, origins);
    let checkoutUrl: string, ref: string;
    if (provider === 'simulator') {
      // Halaman simulasi di situs kita sendiri. Tidak ada uang yang berpindah. Hanya aktif bila DB mengizinkan.
      const base = origins[0] ? origins[0] + (env.SITE_BASE_PATH || '/') : '';
      ref = 'sim-' + pay.payment_id;
      checkoutUrl = `${base}saya/bayar-simulasi.html?ext=${encodeURIComponent(pay.external_id)}&amount=${pay.amount}&ref=${encodeURIComponent(pay.reference)}&back=${encodeURIComponent(success || '')}`;
    } else {
      const inv = await xendit('/v2/invoices', invoiceBody(pay, { email: auth.user.email, success, failure }), pay.external_id);
      checkoutUrl = inv.invoice_url; ref = inv.id;
    }
    const { error: e2 } = await serviceClient().rpc('attach_payment_provider_ref', { p_external_id: pay.external_id, p_provider_ref: ref, p_checkout_url: checkoutUrl });
    if (e2) throw e2;
    return json({ checkout_url: checkoutUrl, payment_id: pay.payment_id }, 200, h);
  } catch (err: any) {
    console.error('payments-create', err?.message, err?.detail);
    return json({ error: err?.message === 'LIVE_PAYMENTS_NOT_APPROVED' ? 'PAYMENTS_DISABLED' : 'PAYMENT_START_FAILED' }, 500, h);
  }
});
