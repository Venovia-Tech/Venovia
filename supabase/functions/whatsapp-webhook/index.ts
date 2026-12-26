// Webhook Meta WhatsApp Cloud API. GET = verifikasi alamat; POST = pesan masuk, balasan dari aplikasi (Coexistence), status kirim.
// Tanpa JWT Supabase; keaslian dicek lewat tanda tangan X-Hub-Signature-256 (WHATSAPP_APP_SECRET).
import { env, json, serviceClient } from '../_shared/supabase.ts';
import { verifySignature, verifyChallenge, parseWebhook } from '../_shared/whatsapp-core.ts';
import { answer, background } from '../_shared/wa-runtime.ts';

const DEBOUNCE_MS = 2500; // tunggu sebentar: pelanggan sering mengirim beberapa pesan pendek berurutan

Deno.serve(async (req) => {
  if (req.method === 'GET') {
    const c = verifyChallenge(new URL(req.url), env.WHATSAPP_VERIFY_TOKEN);
    return c === null ? new Response('Forbidden', { status: 403 }) : new Response(c, { headers: { 'Content-Type': 'text/plain' } });
  }
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  if (!env.WHATSAPP_APP_SECRET) return json({ error: 'NOT_CONFIGURED' }, 503);
  if (Number(req.headers.get('content-length') || 0) > 3_000_000) return json({ error: 'TOO_LARGE' }, 413);
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256'), env.WHATSAPP_APP_SECRET))) return json({ error: 'INVALID_SIGNATURE' }, 401);
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return json({ error: 'BAD_JSON' }, 400); }

  const sb = serviceClient(); let failed = 0;
  const reply = new Map<string, number>(); // percakapan → pesan terakhir
  for (const e of parseWebhook(payload, env.WHATSAPP_PHONE_NUMBER_ID)) {
    const { data, error } = e.kind === 'message'
      ? await sb.rpc('wa_ingest_message', { p_wa_message_id: e.id, p_phone: e.phone, p_user_id: e.user_id, p_name: e.name, p_type: e.type, p_body: e.body, p_payload: null, p_sent_at: e.at })
      : e.kind === 'echo'
        ? await sb.rpc('wa_record_app_reply', { p_wa_message_id: e.id, p_to_phone: e.phone, p_to_user_id: e.user_id, p_type: e.type, p_body: e.body, p_sent_at: e.at })
        : await sb.rpc('wa_update_status', { p_wa_message_id: e.id, p_status: e.status, p_error: e.error });
    if (error) { failed++; console.error('ingest', e.kind, error.message); continue; }
    if (e.kind === 'message' && data?.should_reply) reply.set(data.conversation_id, data.message_id);
  }
  if (reply.size) background((async () => { await new Promise((r) => setTimeout(r, DEBOUNCE_MS)); await Promise.all([...reply].map(([c, m]) => answer(c, m))); })());
  // Gagal simpan → minta Meta mengirim ulang. Aman, karena pesan yang sudah tersimpan tidak dicatat dua kali.
  return failed ? json({ error: 'STORE_FAILED' }, 500) : json({ ok: true });
});
