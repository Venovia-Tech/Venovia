// Penyambung sungguhan (Deno): Supabase, Claude, WhatsApp, Xendit → dipakai whatsapp-webhook, whatsapp-dispatch, whatsapp-admin.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { env, serviceClient, xendit } from './supabase.ts';
import { providerFromEnv, assertLiveAllowed, invoiceBody } from './payments-core.ts';
import { sendText, markRead } from './whatsapp-core.ts';
import { runConversation, type Deps, type TurnResult } from './ai-core.ts';

export const siteUrl = () => {
  const s = env.SITE_PUBLIC_URL || ((env.SITE_ORIGINS || '').split(',')[0]?.trim() ? (env.SITE_ORIGINS || '').split(',')[0].trim() + (env.SITE_BASE_PATH || '/') : '');
  return s && !s.endsWith('/') ? s + '/' : s;
};

export function makeDeps(): Deps {
  const sb = serviceClient();
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw Object.assign(new Error(error.message), { hint: error.hint, code: error.code });
    return data;
  };
  let client: Anthropic | null = null;
  return {
    rpc, siteUrl: siteUrl(), log: (m, x) => console.error('ai', m, x),
    send: (to, body) => sendText(env, to, body),
    markRead: (id) => markRead(env, id),
    async claude(params, timeout) {
      if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY belum diatur');
      client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
      // Bila model menolak karena pengaman, server Anthropic otomatis mencoba model cadangan (tidak tersedia untuk Haiku)
      const haiku = String(params.model).includes('haiku');
      try {
        return await client.beta.messages.create({ ...params, ...(haiku ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }) } as any, { timeout });
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw new Error('Kunci Claude API ditolak (401)');
        if (e instanceof Anthropic.RateLimitError) throw new Error('Claude API: batas pemakaian tercapai (429)');
        if (e instanceof Anthropic.APIConnectionTimeoutError) throw new Error('Claude API: waktu habis');
        if (e instanceof Anthropic.APIError) throw new Error(`Claude API ${e.status ?? ''}: ${String(e.message).slice(0, 200)}`);
        throw e;
      }
    },
    async createAccount(phone, name) {
      // Nomor terbukti milik pelanggan karena pesannya datang dari WhatsApp. Tidak ada SMS / kata sandi yang dikirim.
      const { data, error } = await sb.auth.admin.createUser({ phone: '+' + phone, phone_confirm: true, user_metadata: { full_name: name.slice(0, 120), source: 'whatsapp' } });
      if (error || !data.user) throw new Error('ACCOUNT_CREATE: ' + (error?.message || 'kosong'));
      return data.user.id;
    },
    async checkout(conversationId, bookingId) {
      const provider = providerFromEnv(env);
      if (!provider) throw new Error('PAYMENTS_DISABLED');
      if (provider === 'xendit') assertLiveAllowed(env);
      const pay = await rpc('wa_prepare_payment', { p_conversation_id: conversationId, p_booking_id: bookingId, p_provider: provider });
      if (provider === 'simulator') return { url: null, simulated: true };
      if (pay.checkout_url) return { url: pay.checkout_url, simulated: false };
      const inv = await xendit('/v2/invoices', invoiceBody(pay, {}), pay.external_id);
      await rpc('attach_payment_provider_ref', { p_external_id: pay.external_id, p_provider_ref: inv.id, p_checkout_url: inv.invoice_url });
      return { url: inv.invoice_url, simulated: false };
    },
  };
}

export async function answer(conversationId: string, messageId: number | null): Promise<TurnResult | null> {
  try { return await runConversation(makeDeps(), conversationId, messageId); } catch (e: any) { console.error('answer', conversationId, e?.message); return null; }
}

// Kerjakan setelah respons dikirim (Supabase Edge Runtime)
export const background = (p: Promise<unknown>) => { (globalThis as any).EdgeRuntime?.waitUntil?.(p); };
