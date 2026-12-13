// Webhook Xendit (invoice & refund). Atur URL ini di Dashboard Xendit → Settings → Webhooks.
// Keaslian: header x-callback-token dibandingkan (waktu-konstan) dengan XENDIT_CALLBACK_TOKEN.
// Event dicatat di payment_events (idempoten per event_key); hanya event sah yang mengubah status.
import { env, json, serviceClient } from '../_shared/supabase.ts';
import { safeEqual, normalizeXendit } from '../_shared/payments-core.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  const raw = await req.text();
  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ error: 'BAD_JSON' }, 400); }
  const token = req.headers.get('x-callback-token') || '';
  const valid = Boolean(env.XENDIT_CALLBACK_TOKEN) && safeEqual(token, env.XENDIT_CALLBACK_TOKEN!);
  const ev = normalizeXendit(body);
  const sb = serviceClient();

  if (ev.kind === 'invoice') {
    const { data, error } = await sb.rpc('process_payment_event', {
      p_provider: 'xendit', p_event_key: ev.event_key, p_external_id: ev.external_id, p_status: ev.status,
      p_amount: ev.amount, p_payload: body, p_signature_valid: valid, p_method: ev.method,
    });
    if (error) { console.error('webhook', error.message); return json({ error: 'PROCESSING' }, 500); } // Xendit akan mencoba ulang
    return json({ result: data }, valid ? 200 : 401);
  }
  if (ev.kind === 'refund') {
    if (!valid) return json({ error: 'INVALID_TOKEN' }, 401);
    const { data, error } = await sb.rpc('record_refund_result', { p_refund_id: ev.refund_id, p_status: ev.status, p_provider_ref: ev.provider_ref });
    if (error) { console.error('webhook refund', error.message); return json({ error: 'PROCESSING' }, 500); }
    return json({ result: data });
  }
  return json({ result: 'ignored', reason: ev.reason }, valid ? 200 : 401);
});
