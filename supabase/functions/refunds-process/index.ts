// Admin/keuangan memproses refund yang sudah DISETUJUI (admin_decide_refund).
// POST { refund_id, manual_transfer_ref? }
//  - Pembayaran Xendit → API Refund Xendit (hasil akhir datang lewat webhook refund.*)
//  - Simulator → langsung selesai (staging)
//  - manual_transfer_ref → keuangan sudah transfer manual (mis. VA yang tidak mendukung refund API)
import { env, cors, json, userClient, serviceClient, xendit } from '../_shared/supabase.ts';
import { assertLiveAllowed } from '../_shared/payments-core.ts';

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  try {
    const { refund_id, manual_transfer_ref } = await req.json();
    const user = userClient(req);
    const { data: isFin } = await user.rpc('is_staff', { p_roles: ['admin', 'finance'] });
    if (!isFin) return json({ error: 'FORBIDDEN' }, 403, h);
    const sb = serviceClient();
    const { data: r } = await sb.from('refunds').select('id, amount, status, booking_id, payment:payments(provider, provider_ref)').eq('id', refund_id).maybeSingle();
    if (!r) return json({ error: 'NOT_FOUND' }, 404, h);
    if (!['approved', 'failed'].includes(r.status)) return json({ error: 'NOT_APPROVED' }, 409, h);
    let pay: any = (r as any).payment;
    if (!pay) { // refund dari pembatalan: ambil pembayaran lunas terakhir booking ini
      const { data } = await sb.from('payments').select('provider, provider_ref').eq('booking_id', r.booking_id).in('status', ['paid', 'partially_refunded']).order('paid_at', { ascending: false }).limit(1).maybeSingle();
      pay = data;
    }
    const rec = (status: string, ref: string | null) => sb.rpc('record_refund_result', { p_refund_id: r.id, p_status: status, p_provider_ref: ref });
    if (typeof manual_transfer_ref === 'string' && manual_transfer_ref.length >= 3) { await rec('completed', 'MANUAL:' + manual_transfer_ref); return json({ result: 'completed' }, 200, h); }
    if (pay?.provider === 'simulator') { await rec('completed', 'SIM-REFUND'); return json({ result: 'completed' }, 200, h); }
    if (pay?.provider === 'xendit' && pay.provider_ref) {
      assertLiveAllowed(env);
      const out = await xendit('/refunds', { invoice_id: pay.provider_ref, reference_id: r.id, amount: Number(r.amount), reason: 'CANCELLATION' }, 'refund-' + r.id);
      await rec(out.status === 'SUCCEEDED' ? 'completed' : out.status === 'FAILED' ? 'failed' : 'processing', out.id);
      return json({ result: out.status }, 200, h);
    }
    return json({ error: 'MANUAL_TRANSFER_REQUIRED' }, 409, h);
  } catch (err: any) {
    console.error('refunds-process', err?.message, err?.detail);
    return json({ error: 'REFUND_FAILED', detail: err?.message }, 500, h);
  }
});
