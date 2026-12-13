// Klien Supabase untuk Edge Function. SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY disediakan otomatis oleh Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const env = Deno.env.toObject();

export const cors = (origin: string | null) => {
  const allowed = (env.SITE_ORIGINS || '').split(',').map((s) => s.trim());
  return {
    'Access-Control-Allow-Origin': origin && allowed.includes(origin) ? origin : allowed[0] || '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
};
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// Klien atas nama pengguna (RLS & auth.uid() berlaku)
export function userClient(req: Request) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
    auth: { persistSession: false },
  });
}
// Klien server (service role) — HANYA di Edge Function, tidak pernah di browser
export function serviceClient() {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export async function xendit(path: string, body: unknown, idempotencyKey?: string) {
  const res = await fetch('https://api.xendit.co' + path, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(env.XENDIT_SECRET_KEY + ':'),
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-key': idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error('XENDIT_' + (data.error_code || res.status)), { detail: data.message });
  return data;
}
