// Terjadwal tiap menit (Supabase Cron, header x-cron-secret = WHATSAPP_CRON_SECRET):
// 1) kirim antrean (konfirmasi reservasi, percobaan ulang), 2) jawab percakapan yang terlewat karena proses terhenti.
import { env, json, serviceClient } from '../_shared/supabase.ts';
import { safeEqual } from '../_shared/payments-core.ts';
import { sendText, waConfigured } from '../_shared/whatsapp-core.ts';
import { answer, background, siteUrl } from '../_shared/wa-runtime.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  if (!env.WHATSAPP_CRON_SECRET || !safeEqual(req.headers.get('x-cron-secret') || '', env.WHATSAPP_CRON_SECRET)) return json({ error: 'UNAUTHORIZED' }, 401);
  if (!waConfigured(env)) return json({ ok: true, whatsapp: 'off' }); // antrean dibiarkan sampai WhatsApp diatur
  const sb = serviceClient(); const out = { sent: 0, failed: 0, resumed: 0 };
  const { data: items, error } = await sb.rpc('wa_claim_outbox', { p_limit: 20 });
  if (error) return json({ error: error.message }, 500);
  for (const m of items || []) {
    let res: Awaited<ReturnType<typeof sendText>>;
    if (!m.window_open) res = { ok: false, error: 'Lewat 24 jam sejak pesan terakhir pelanggan. Perlu template Meta.', retry: false };
    else {
      const link = m.pass_token && siteUrl() ? `${siteUrl()}saya/pass.html#${m.pass_token}` : '(minta QR dengan membalas pesan ini)';
      res = await sendText(env, { phone: m.phone, wa_user_id: m.wa_user_id }, String(m.body).replaceAll('{{pass_link}}', link));
    }
    await sb.rpc('wa_finish_send', { p_message_id: m.id, p_wa_message_id: res.ok ? res.id : null, p_error: res.ok ? null : res.error, p_retry: res.ok ? false : res.retry });
    out[res.ok ? 'sent' : 'failed']++;
  }
  const { data: pending } = await sb.rpc('wa_pending_turns', { p_limit: 5 });
  out.resumed = (pending || []).length;
  if (out.resumed) background(Promise.all((pending as string[]).map((c) => answer(c, null))));
  return json({ ok: true, ...out });
});
