// KHUSUS STAGING: menyelesaikan pembayaran simulasi lewat jalur yang SAMA dengan webhook (process_payment_event).
// Ditolak bila PAYMENTS_PROVIDER bukan "simulator" ATAU database tidak mengizinkan (app_settings payments.simulator_enabled).
import { env, cors, json, userClient, serviceClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if ((env.PAYMENTS_PROVIDER || '') !== 'simulator') return json({ error: 'SIMULATOR_DISABLED' }, 403, h);
  const { external_id, outcome } = await req.json().catch(() => ({}));
  if (typeof external_id !== 'string' || !['PAID', 'EXPIRED', 'FAILED'].includes(outcome)) return json({ error: 'BAD_REQUEST' }, 400, h);
  const user = userClient(req);
  const { data: auth } = await user.auth.getUser();
  if (!auth?.user) return json({ error: 'AUTH_REQUIRED' }, 401, h);
  const sb = serviceClient();
  const { data: enabled } = await sb.rpc('_simulator_enabled');
  if (!enabled) return json({ error: 'SIMULATOR_DISABLED' }, 403, h);
  // pembayaran harus milik pengguna ini
  const { data: p } = await sb.from('payments').select('id, amount, provider, booking:bookings(customer_id)').eq('external_id', external_id).maybeSingle();
  if (!p || p.provider !== 'simulator' || (p as any).booking?.customer_id !== auth.user.id) return json({ error: 'NOT_FOUND' }, 404, h);
  const { data, error } = await sb.rpc('process_payment_event', {
    p_provider: 'simulator', p_event_key: `sim:${p.id}:${outcome}`, p_external_id: external_id, p_status: outcome,
    p_amount: p.amount, p_payload: { simulated: true, outcome }, p_signature_valid: true, p_method: 'SIMULATOR',
  });
  if (error) return json({ error: 'PROCESSING' }, 500, h);
  return json({ result: data }, 200, h);
});
