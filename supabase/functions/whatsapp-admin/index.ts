// Aksi dashboard yang butuh rahasia server. Hak akses diperiksa database dengan sesi staf (ops_* menolak bukan staf).
// POST { action: 'status' | 'send' | 'playground' | 'simulate_payment', ... }
import { env, cors, json, userClient, serviceClient } from '../_shared/supabase.ts';
import { providerFromEnv } from '../_shared/payments-core.ts';
import { sendText, waConfigured } from '../_shared/whatsapp-core.ts';
import { makeDeps, siteUrl } from '../_shared/wa-runtime.ts';
import { runTurn } from '../_shared/ai-core.ts';

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405, h);
  const code = (m?: string) => (String(m || '').match(/[A-Z][A-Z_]{3,}/) || ['FAILED'])[0];
  try {
    const b = await req.json().catch(() => ({}));
    const user = userClient(req);
    const { error: denied } = await user.rpc('ops_settings'); // hanya admin / support
    if (denied) return json({ error: code(denied.message) === 'FORBIDDEN' ? 'FORBIDDEN' : 'AUTH_REQUIRED' }, 403, h);
    const sb = serviceClient();

    if (b.action === 'status') {
      const has = (k: string) => !!env[k];
      return json({ claude: has('ANTHROPIC_API_KEY'), whatsapp_send: waConfigured(env), whatsapp_webhook: has('WHATSAPP_APP_SECRET') && has('WHATSAPP_VERIFY_TOKEN'), cron: has('WHATSAPP_CRON_SECRET'),
        payments: providerFromEnv(env), site: !!siteUrl(), webhook_url: `${env.SUPABASE_URL}/functions/v1/whatsapp-webhook` }, 200, h); // hanya ada / tidak, tidak pernah nilainya
    }
    if (b.action === 'send') {
      if (!waConfigured(env)) return json({ error: 'WHATSAPP_NOT_CONFIGURED' }, 409, h);
      const { data: m, error } = await user.rpc('ops_prepare_reply', { p_id: b.conversation_id, p_body: b.body });
      if (error) return json({ error: code(error.message) }, 409, h);
      const r = await sendText(env, { phone: m.phone, wa_user_id: m.wa_user_id }, String(b.body).trim());
      await sb.rpc('wa_finish_send', { p_message_id: m.message_id, p_wa_message_id: r.ok ? r.id : null, p_error: r.ok ? null : r.error, p_retry: r.ok ? false : r.retry });
      return r.ok ? json({ ok: true }, 200, h) : json({ error: 'SEND_FAILED', detail: r.error, queued: r.retry }, 502, h);
    }
    if (b.action === 'playground') {
      if (!b.reset && !env.ANTHROPIC_API_KEY) return json({ error: 'CLAUDE_NOT_CONFIGURED' }, 409, h);
      const { data: p, error } = await user.rpc('ops_playground_send', { p_body: b.body ?? '', p_reset: !!b.reset });
      if (error) return json({ error: code(error.message) }, 409, h);
      if (!p.message_id) return json({ conversation_id: p.conversation_id }, 200, h);
      const r = await runTurn(makeDeps(), p.conversation_id, p.message_id);
      return json({ conversation_id: p.conversation_id, status: r.status, reason: r.reason }, 200, h);
    }
    if (b.action === 'simulate_payment') {
      // Jalur yang sama dengan webhook pembayaran; hanya bila simulator aktif di server DAN database (staging)
      const { data: enabled } = await sb.rpc('_simulator_enabled');
      if (providerFromEnv(env) !== 'simulator' || !enabled) return json({ error: 'SIMULATOR_DISABLED' }, 403, h);
      const { data: bk } = await sb.from('bookings').select('id, conversation_id').eq('id', b.booking_id).maybeSingle();
      if (!bk?.conversation_id) return json({ error: 'NOT_FOUND' }, 404, h);
      const { data: pay, error } = await sb.rpc('wa_prepare_payment', { p_conversation_id: bk.conversation_id, p_booking_id: bk.id, p_provider: 'simulator' });
      if (error) return json({ error: code(error.message) }, 409, h);
      const { data, error: e2 } = await sb.rpc('process_payment_event', { p_provider: 'simulator', p_event_key: `sim:${pay.payment_id}:PAID`, p_external_id: pay.external_id, p_status: 'PAID',
        p_amount: pay.amount, p_payload: { simulated: true, by: 'dashboard' }, p_signature_valid: true, p_method: 'SIMULATOR' });
      if (e2) return json({ error: code(e2.message) }, 409, h);
      return json({ result: data }, 200, h);
    }
    return json({ error: 'BAD_REQUEST' }, 400, h);
  } catch (e: any) {
    console.error('whatsapp-admin', e?.message);
    return json({ error: 'FAILED' }, 500, h);
  }
});
