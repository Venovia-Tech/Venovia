// Logika WhatsApp Cloud API TANPA dependensi luar (diuji dengan Node di tests/whatsapp-core.test.mjs).
import { safeEqual, type Env } from './payments-core.ts';

// ---------- Keaslian webhook: X-Hub-Signature-256 = HMAC-SHA256(isi mentah, App Secret) ----------
export async function hmacHex(raw: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(raw)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function verifySignature(raw: string, header: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  return safeEqual(header.slice(7).toLowerCase(), await hmacHex(raw, secret));
}

// Verifikasi alamat webhook (GET) saat didaftarkan di Meta
export function verifyChallenge(url: URL, token: string | undefined): string | null {
  const q = url.searchParams;
  if (!token || q.get('hub.mode') !== 'subscribe' || !safeEqual(q.get('hub.verify_token') || '', token)) return null;
  return q.get('hub.challenge') || '';
}

// ---------- Normalisasi payload ----------
export type WaEvent =
  | { kind: 'message'; id: string; phone: string | null; user_id: string | null; name: string | null; type: string; body: string | null; at: string }
  | { kind: 'echo'; id: string; phone: string | null; user_id: string | null; type: string; body: string | null; at: string }
  | { kind: 'status'; id: string; status: string; error: string | null };

const iso = (ts: unknown) => { const n = Number(ts); return new Date(n > 0 ? n * 1000 : Date.now()).toISOString(); };
const digits = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return /^\d{8,15}$/.test(d) ? d : null; };
// Jenis yang bukan pesan dari pelanggan (tidak perlu disimpan / dijawab)
const SKIP = new Set(['reaction', 'system', 'unsupported', 'errors', 'revoke', 'edit']);

export function messageText(m: any): string | null {
  switch (m?.type) {
    case 'text': return m.text?.body ?? null;
    case 'button': return m.button?.text ?? null;
    case 'interactive': return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
    case 'location': return m.location ? `Lokasi: ${[m.location.name, m.location.address].filter(Boolean).join(', ') || `${m.location.latitude}, ${m.location.longitude}`}` : null;
    default: return m?.[m?.type]?.caption ?? null; // foto / dokumen / video dengan keterangan
  }
}

// phoneNumberId: hanya proses nomor kita (satu Meta App bisa menerima kejadian dari beberapa nomor)
export function parseWebhook(payload: any, phoneNumberId?: string): WaEvent[] {
  const out: WaEvent[] = [];
  if (payload?.object !== 'whatsapp_business_account') return out;
  for (const e of Array.isArray(payload.entry) ? payload.entry : []) for (const c of Array.isArray(e?.changes) ? e.changes : []) {
    const v = c?.value ?? {};
    if (phoneNumberId && v.metadata?.phone_number_id && String(v.metadata.phone_number_id) !== phoneNumberId) continue;
    if (c.field === 'messages') {
      const contacts: any[] = Array.isArray(v.contacts) ? v.contacts : [];
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        if (!m?.id || SKIP.has(m.type)) continue;
        const ct = contacts.find((x) => (m.from && x?.wa_id === m.from) || (m.from_user_id && x?.user_id === m.from_user_id)) ?? (contacts.length === 1 ? contacts[0] : null);
        const phone = digits(m.from) ?? digits(ct?.wa_id), user_id = m.from_user_id ?? ct?.user_id ?? null;
        if (!phone && !user_id) continue;
        out.push({ kind: 'message', id: String(m.id), phone, user_id, name: ct?.profile?.name ?? null, type: String(m.type || 'text'), body: messageText(m), at: iso(m.timestamp) });
      }
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        if (!s?.id || !s.status) continue;
        const er = s.errors?.[0];
        out.push({ kind: 'status', id: String(s.id), status: String(s.status), error: er ? `${er.code ?? ''} ${er.title ?? er.message ?? ''}`.trim() : null });
      }
    } else if (c.field === 'smb_message_echoes') {
      // Coexistence: admin membalas dari aplikasi WhatsApp Business
      for (const m of Array.isArray(v.message_echoes) ? v.message_echoes : []) {
        if (!m?.id || SKIP.has(m.type)) continue;
        const phone = digits(m.to), user_id = m.to_user_id ?? null;
        if (!phone && !user_id) continue;
        out.push({ kind: 'echo', id: String(m.id), phone, user_id, type: String(m.type || 'text'), body: messageText(m), at: iso(m.timestamp) });
      }
    }
    // field lain (history, smb_app_state_sync, …) cukup diterima
  }
  return out;
}

// ---------- Kirim ----------
export type Recipient = { phone: string | null; wa_user_id: string | null };
export const waConfigured = (env: Env) => !!(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
export const graphUrl = (env: Env) => `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION || 'v26.0'}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

export function textPayload(to: Recipient, body: string) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', ...(to.phone ? { to: to.phone } : { recipient: to.wa_user_id }), type: 'text', text: { body, preview_url: /https:\/\//.test(body) } };
}

export type SendResult = { ok: true; id: string | null } | { ok: false; error: string; retry: boolean };
export async function sendText(env: Env, to: Recipient, body: string, f: typeof fetch = fetch): Promise<SendResult> {
  if (!waConfigured(env)) return { ok: false, error: 'WhatsApp belum dikonfigurasi', retry: false };
  let res: Response;
  try {
    res = await f(graphUrl(env), { method: 'POST', headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(textPayload(to, body)), signal: AbortSignal.timeout(15000) });
  } catch (e: any) {
    // Koneksi putus / waktu habis: pesan mungkin sudah terkirim → jangan diulang (hindari pesan ganda)
    return { ok: false, error: `Jaringan: ${e?.name || 'gagal'}`, retry: false };
  }
  const data: any = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, id: data.messages?.[0]?.id ?? null };
  const code = data.error?.code;
  return { ok: false, error: `Meta ${res.status}${code ? ' #' + code : ''}: ${String(data.error?.message || 'ditolak').slice(0, 300)}`,
    retry: res.status === 429 || res.status === 503 || [4, 80007, 130429, 131056].includes(code) }; // ditolak karena terlalu cepat → aman diulang
}

// Tanda dibaca + "sedang mengetik". Gagal tidak masalah.
export async function markRead(env: Env, messageId: string | null, f: typeof fetch = fetch) {
  if (!waConfigured(env) || !messageId) return;
  try {
    const r = await f(graphUrl(env), { method: 'POST', headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId, typing_indicator: { type: 'text' } }), signal: AbortSignal.timeout(5000) });
    await r.body?.cancel();
  } catch { /* abaikan */ }
}

// Markdown → format WhatsApp, dan batas panjang satu pesan (4096)
export function toWhatsApp(text: string, max = 3900): string {
  let t = text.replace(/\r/g, '').replace(/\*\*([^*\n]+)\*\*/g, '*$1*').replace(/^#{1,6}\s+(.+)$/gm, '*$1*').replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1: $2').replace(/^\s*[*]\s+/gm, '- ').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length > max) { const cut = t.lastIndexOf('\n', max); t = t.slice(0, cut > max / 2 ? cut : max).trimEnd() + '…'; }
  return t;
}
