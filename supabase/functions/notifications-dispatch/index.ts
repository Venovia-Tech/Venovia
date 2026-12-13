// Kirim antrean notifikasi (email + WhatsApp opsional). Dipanggil terjadwal (Supabase Cron, tiap 1–5 menit)
// dengan header x-cron-secret = NOTIFY_CRON_SECRET. Tanpa provider email → ditandai "skipped" (notifikasi di aplikasi tetap ada).
import { env, json, serviceClient } from '../_shared/supabase.ts';
import { safeEqual, emailProvider, waProvider, renderEmail, renderWhatsApp, waNumber, WA_TYPES, type Notif } from '../_shared/notify-core.ts';

async function sendResend(to: string, m: { subject: string; html: string; text: string }, idem: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idem },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject: m.subject, html: m.html, text: m.text, ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}) }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
async function sendFonnte(target: string, message: string) {
  const res = await fetch('https://api.fonnte.com/send', {
    method: 'POST', headers: { Authorization: env.FONNTE_TOKEN! }, body: new URLSearchParams({ target, message, countryCode: '62' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status === false) throw new Error(`fonnte ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  const secret = req.headers.get('x-cron-secret') || '';
  if (!env.NOTIFY_CRON_SECRET || !safeEqual(secret, env.NOTIFY_CRON_SECRET)) return json({ error: 'UNAUTHORIZED' }, 401);
  const site = env.SITE_PUBLIC_URL || (env.SITE_ORIGINS || '').split(',')[0]?.trim() + (env.SITE_BASE_PATH || '/');
  const sb = serviceClient();
  const { data: items, error } = await sb.rpc('claim_notifications', { p_limit: 25 });
  if (error) return json({ error: error.message }, 500);
  const ep = emailProvider(env), wp = waProvider(env);
  const out = { sent: 0, skipped: 0, failed: 0, wa_sent: 0 };
  for (const n of (items || []) as Notif[]) {
    let status = 'skipped', err: string | null = null, wa: string | null = null;
    try {
      if (ep && n.email) { await sendResend(n.email, renderEmail(n, site), 'notif-' + n.id); status = 'sent'; }
      else err = ep ? 'tanpa alamat email' : 'provider email belum diatur';
    } catch (e: any) { status = 'failed'; err = String(e?.message || e); }
    if (wp && n.whatsapp_opt_in && WA_TYPES.has(n.type) && (n.attempt ?? 1) === 1) {
      const to = waNumber(n.phone);
      if (to) { try { await sendFonnte(to, renderWhatsApp(n, site)); wa = 'sent'; out.wa_sent++; } catch (e: any) { wa = 'failed'; console.error('wa', e?.message); } }
      else wa = 'skipped';
    }
    await sb.rpc('finish_notification', { p_id: n.id, p_email_status: status, p_error: err, p_wa_status: wa });
    out[status as 'sent' | 'skipped' | 'failed']++;
  }
  return json({ processed: (items || []).length, ...out, email: ep || 'off', whatsapp: wp || 'off' });
});
