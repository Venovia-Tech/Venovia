// Memulai pembayaran: server (Edge Function "payments-create") menghitung jumlah dari database,
// membuat invoice di gateway, lalu kita arahkan pelanggan ke halaman pembayaran gateway.
// Status LUNAS hanya ditetapkan oleh webhook terverifikasi, tidak pernah dari halaman kembali ini.
import { getClient, friendlyError } from './backend.js';
import { url } from './util.js';

export async function startPayment(bookingId) {
  const sb = await getClient();
  const back = new URL(url('saya/pesanan.html?id=' + encodeURIComponent(bookingId)), location.href).href;
  const { data, error } = await sb.functions.invoke('payments-create', {
    body: { booking_id: bookingId, success_url: back + '&paid=1', failure_url: back },
  });
  if (error || !data?.checkout_url) {
    const e = new Error(error?.message || data?.error || 'PAYMENT_START_FAILED');
    e.friendly = data?.error === 'NOT_PAYABLE' ? 'Pesanan ini sudah tidak bisa dibayar (waktu habis atau sudah lunas).' : friendlyError(e);
    throw e;
  }
  location.assign(data.checkout_url);
}
