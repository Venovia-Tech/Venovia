// Logika inti notifikasi TANPA dependensi luar (diuji Node: tests/edge-core.test.mjs).
// Email transaksional saja (bukan promosi). WhatsApp hanya bila pengguna setuju (whatsapp_opt_in) dan provider diatur.

export type Env = Record<string, string | undefined>;

// Perbandingan waktu-konstan (sama dengan payments-core; diduplikasi agar fungsi ini mandiri)
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
export type Notif = {
  id: string; type: string; title: string; body?: string | null; link?: string | null; attempt?: number;
  email?: string | null; name?: string | null; phone?: string | null; whatsapp_opt_in?: boolean;
  reference?: string | null; starts_at?: string | null;
};

export function emailProvider(env: Env): 'resend' | null {
  return (env.EMAIL_PROVIDER || '').toLowerCase() === 'resend' && env.RESEND_API_KEY && env.EMAIL_FROM ? 'resend' : null;
}
export function waProvider(env: Env): 'fonnte' | null {
  return (env.WHATSAPP_PROVIDER || '').toLowerCase() === 'fonnte' && env.FONNTE_TOKEN ? 'fonnte' : null;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// Tautan hanya ke situs sendiri (link dari database berupa path relatif)
export function absoluteLink(link: string | null | undefined, siteUrl: string): string {
  const base = siteUrl.endsWith('/') ? siteUrl : siteUrl + '/';
  if (!link || /^[a-z]+:/i.test(link) || link.startsWith('//')) return base;
  return base + link.replace(/^\/+/, '');
}

const fmtWIB = (ts: string) => new Date(ts).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) + ' WIB';

export function renderEmail(n: Notif, siteUrl: string) {
  const link = absoluteLink(n.link, siteUrl);
  const hello = n.name ? `Halo ${n.name},` : 'Halo,';
  const lines = [n.body || '', n.reference ? `Kode pesanan: ${n.reference}` : '', n.starts_at ? `Jadwal: ${fmtWIB(n.starts_at)}` : ''].filter(Boolean);
  const subject = `${n.title}${n.reference ? ' · ' + n.reference : ''} — VENOVIA`;
  const text = [hello, '', n.title, ...lines, '', `Buka: ${link}`, '', 'Email ini dikirim otomatis karena ada aktivitas di akun VENOVIA kamu.'].join('\n');
  const html = `<!doctype html><html lang="id"><body style="margin:0;background:#050810;font-family:Arial,Helvetica,sans-serif;color:#DCEBFF">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050810;padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#0A1020;border:1px solid #163B75;border-radius:16px">
<tr><td style="padding:24px 28px 8px;font-size:20px;font-weight:bold;letter-spacing:2px;color:#8BD8FF">VENOVIA</td></tr>
<tr><td style="padding:8px 28px;font-size:15px">${esc(hello)}</td></tr>
<tr><td style="padding:4px 28px;font-size:19px;font-weight:bold;color:#ffffff">${esc(n.title)}</td></tr>
${lines.map((l) => `<tr><td style="padding:4px 28px;font-size:15px;line-height:1.5">${esc(l)}</td></tr>`).join('')}
<tr><td style="padding:20px 28px"><a href="${esc(link)}" style="display:inline-block;background:#2563EB;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold">Buka di VENOVIA</a></td></tr>
<tr><td style="padding:8px 28px 24px;font-size:12px;color:#8aa0c0">Email ini dikirim otomatis karena ada aktivitas di akun VENOVIA kamu. Jangan balas email ini; hubungi kami lewat menu Bantuan.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html, link };
}

export function renderWhatsApp(n: Notif, siteUrl: string) {
  const link = absoluteLink(n.link, siteUrl);
  return [`*${n.title}*`, n.body || '', n.reference ? `Kode: ${n.reference}` : '', n.starts_at ? `Jadwal: ${fmtWIB(n.starts_at)}` : '', link].filter(Boolean).join('\n');
}

// Nomor Indonesia ke format 62xxxxxxxx
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let p = phone.replace(/[^0-9+]/g, '');
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('0')) p = '62' + p.slice(1);
  return /^62[0-9]{8,13}$/.test(p) ? p : null;
}

// Jenis yang layak dikirim lewat WhatsApp (penting & berwaktu). Lainnya cukup email + notifikasi di aplikasi.
export const WA_TYPES = new Set(['booking_confirmed', 'venue_request_approved', 'venue_request_rejected', 'booking_cancelled', 'refund_completed', 'partner_new_request', 'partner_booking_confirmed']);
