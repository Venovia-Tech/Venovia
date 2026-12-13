// Logika inti pembayaran TANPA dependensi luar, supaya bisa diuji dengan Node (tests/edge-core.test.mjs)
// dan dipakai Edge Function (Deno). Semua uang dalam rupiah bulat.

export type Env = Record<string, string | undefined>;

// Perbandingan waktu-konstan (mencegah tebak token lewat waktu respons)
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function providerFromEnv(env: Env): 'xendit' | 'simulator' | null {
  const p = (env.PAYMENTS_PROVIDER || '').toLowerCase();
  if (p === 'xendit') return env.XENDIT_SECRET_KEY ? 'xendit' : null;
  if (p === 'simulator') return 'simulator';
  return null;
}

// Kunci rahasia Xendit: xnd_development_* = sandbox, xnd_production_* = live (harus diizinkan eksplisit)
export function xenditMode(secret: string | undefined): 'sandbox' | 'live' | null {
  if (!secret) return null;
  if (secret.startsWith('xnd_development_')) return 'sandbox';
  if (secret.startsWith('xnd_production_')) return 'live';
  return null;
}
export function assertLiveAllowed(env: Env) {
  if (xenditMode(env.XENDIT_SECRET_KEY) === 'live' && env.PAYMENTS_LIVE_APPROVED !== 'yes') {
    throw new Error('LIVE_PAYMENTS_NOT_APPROVED');
  }
}

// Hanya izinkan kembali ke situs kita (cegah open redirect lewat invoice)
export function safeRedirect(url: string | undefined, allowedOrigins: string[]): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return allowedOrigins.includes(u.origin) && u.protocol === 'https:' ? u.href : undefined;
  } catch { return undefined; }
}
export const originsFromEnv = (env: Env) => (env.SITE_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

export function invoiceBody(p: { external_id: string; amount: number; description: string; expires_at?: string | null },
  opts: { email?: string; success?: string; failure?: string; now?: number }) {
  const now = opts.now ?? Date.now();
  const secs = p.expires_at ? Math.floor((new Date(p.expires_at).getTime() - now) / 1000) : 3600;
  return {
    external_id: p.external_id,
    amount: Number(p.amount),
    currency: 'IDR',
    description: p.description,
    invoice_duration: Math.max(300, Math.min(secs, 86400)),
    ...(opts.email ? { payer_email: opts.email } : {}),
    ...(opts.success ? { success_redirect_url: opts.success } : {}),
    ...(opts.failure ? { failure_redirect_url: opts.failure } : {}),
  };
}

// Normalisasi callback Xendit → argumen process_payment_event / record_refund_result
export type Normalized =
  | { kind: 'invoice'; event_key: string; external_id: string; status: string; amount: number; method: string | null }
  | { kind: 'refund'; event_key: string; refund_id: string; status: 'completed' | 'failed' | 'processing'; provider_ref: string }
  | { kind: 'ignored'; reason: string };

export function normalizeXendit(body: any): Normalized {
  if (body && typeof body.event === 'string' && body.event.startsWith('refund.')) {
    const d = body.data || {};
    const st = body.event === 'refund.succeeded' ? 'completed' : body.event === 'refund.failed' ? 'failed' : 'processing';
    if (!d.reference_id) return { kind: 'ignored', reason: 'refund_without_reference' };
    return { kind: 'refund', event_key: `refund:${d.id}:${body.event}`, refund_id: String(d.reference_id), status: st, provider_ref: String(d.id || '') };
  }
  if (body && body.external_id && body.status) {
    const status = String(body.status).toUpperCase();
    const amount = Number(body.paid_amount ?? body.amount);
    return { kind: 'invoice', event_key: `invoice:${body.id}:${status}`, external_id: String(body.external_id), status: status === 'SETTLED' ? 'PAID' : status,
      amount, method: body.payment_method ? String(body.payment_method) + (body.payment_channel ? ':' + body.payment_channel : '') : null };
  }
  return { kind: 'ignored', reason: 'unknown_payload' };
}
