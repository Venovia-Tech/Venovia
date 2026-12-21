// Detail pesanan (mode live): ringkasan, hitung mundur penahanan, pembayaran, dan e-ticket/pass dengan QR.
import { $, esc, url, params, rupiah, LOCALE } from '../core/util.js';
import { toast } from '../core/ui.js';
import { CONFIG } from '../config.js';
import { ICON } from '../core/icons.js';

const body = $('[data-order-body]');
const STATUS = {
  draft: ['', 'Draf'], pending: ['warn', 'Menunggu konfirmasi venue'], held: ['warn', 'Menunggu pembayaran'], awaiting_payment: ['warn', 'Menunggu pembayaran'],
  confirmed: ['ok', 'Terkonfirmasi'], cancelled: ['', 'Dibatalkan'], expired: ['', 'Kedaluwarsa'], completed: ['ok', 'Selesai'], refunded: ['', 'Dikembalikan'],
};
const PILLAR = { venue_rental: ['Sewa venue', 'venue/detail.html?id='], table_reservation: ['Reservasi meja', 'meja/detail.html?id='], event_ticket: ['Tiket acara', 'acara/detail.html?id='] };
const when = (ts) => new Date(ts).toLocaleString(LOCALE, { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

if (!CONFIG.live) {
  body.innerHTML = `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><b>Detail pesanan tersedia setelah akun aktif</b><p class="small">Di versi demo, lihat aktivitas di perangkat ini.</p><a class="btn btn-primary btn-sm" href="${url('saya/')}">Aktivitas saya</a></div>`;
} else {
  init();
}

async function init() {
  const be = await import('../core/backend.js');
  await be.requireUser();
  const id = params().id;
  let timer;

  async function load() {
    clearInterval(timer);
    let d;
    try { d = await be.rpc('my_booking_detail', { p_booking_id: id }); }
    catch (err) {
      body.innerHTML = `<div class="notice warn">${esc(/NOT_FOUND|invalid input/.test(err.message) ? 'Pesanan tidak ditemukan di akunmu.' : err.friendly)} <a class="link" href="${url('saya/')}">Kembali ke Akun saya</a></div>`;
      return;
    }
    const skew = Date.now() - new Date(d.now).getTime(); // selisih jam perangkat vs server
    const [label, path] = PILLAR[d.pillar] || ['Pesanan', ''];
    const [cls, st] = STATUS[d.status] || ['', d.status];
    const holding = ['held', 'awaiting_payment'].includes(d.status) && d.hold_expires_at;
    const due = Math.max(0, Number(d.amount_due_now) - Number(d.amount_paid));
    const passes = d.passes || [];

    body.innerHTML = `<div class="detail-layout">
      <div class="stack" style="gap:20px">
        <div class="card-panel stack" style="gap:10px">
          <div class="row" style="justify-content:space-between"><span class="eyebrow">${esc(label)}</span><span class="badge ${cls}" data-status>${esc(st)}</span></div>
          <h2 style="font-size:1.5rem">${d.slug ? `<a class="link" href="${url(path + encodeURIComponent(d.slug))}">${esc(d.title)}</a>` : esc(d.title)}</h2>
          <div><span class="xs muted">Kode pesanan</span><br><span class="ref-code">${esc(d.reference)}</span></div>
          ${d.starts_at ? `<div class="sum-row"><span>Waktu</span><b>${esc(when(d.starts_at))}</b></div>` : ''}
          ${d.guest_count ? `<div class="sum-row"><span>${d.pillar === 'event_ticket' ? 'Jumlah tiket' : 'Tamu'}</span><b>${d.guest_count}</b></div>` : ''}
          ${d.contact_name ? `<div class="sum-row"><span>Pemesan</span><b>${esc(d.contact_name)}${d.contact_phone ? ' · ' + esc(d.contact_phone) : ''}</b></div>` : ''}
        </div>
        ${holding ? `<div class="notice" data-hold-box>Pesanan ditahan untukmu selama <b data-countdown>--:--</b>. Lewat dari itu, ${d.pillar === 'event_ticket' ? 'kursi/tiket' : d.pillar === 'table_reservation' ? 'meja' : 'jadwal'} otomatis dilepas.</div>` : ''}
        ${d.status === 'pending' ? '<div class="notice info">Permintaanmu sudah dikirim ke venue. Setelah venue menyetujui, kamu bisa membayar deposit di halaman ini.</div>' : ''}
        <div class="stack" style="gap:12px" data-passes>
          <h2 style="font-size:1.3rem">${d.pillar === 'event_ticket' ? 'E-ticket' : 'Pass masuk'}</h2>
          ${passes.length ? passes.map((p) => `<div class="card-panel row" style="gap:16px;align-items:center;flex-wrap:wrap">
              <div class="qr" data-qr="${esc(p.token || '')}" style="width:148px;height:148px;background:#fff;border-radius:12px;padding:8px;flex:none;display:grid;place-items:center">${p.token ? '' : '<span class="xs" style="color:#333;text-align:center">QR muncul setelah lunas</span>'}</div>
              <div class="grow"><b>${esc(p.label)}</b><div class="small muted">${p.status === 'used' ? 'Sudah dipakai' : p.status === 'void' ? 'Tidak berlaku' : 'Tunjukkan QR ini di pintu masuk'}</div>
                <div class="xs muted mt-1">Jangan bagikan QR ke orang lain. Satu QR hanya bisa dipindai sekali.</div></div></div>`).join('')
            : `<p class="muted small">${['confirmed', 'completed'].includes(d.status) ? 'Pass sedang disiapkan.' : 'E-ticket / pass dengan kode QR terbit otomatis setelah pembayaran terverifikasi.'}</p>`}
        </div>
      </div>
      <aside class="sticky"><div class="booking-card">
        <b>Rincian</b>
        ${d.items.map((i) => `<div class="sum-row"><span>${i.quantity > 1 ? i.quantity + '× ' : ''}${esc(i.description)}</span><b>${rupiah(i.amount)}</b></div>`).join('')}
        ${d.min_spend ? `<div class="sum-row"><span class="muted">Min. spend di venue (dibayar di tempat)</span><span>${rupiah(d.min_spend)}</span></div>` : ''}
        ${d.pillar === 'venue_rental' && d.subtotal ? `<div class="sum-row"><span>Total sewa</span><b>${rupiah(d.subtotal)}</b></div>` : ''}
        <div class="sum-row total"><span>${['confirmed', 'completed'].includes(d.status) ? 'Sudah dibayar' : 'Bayar sekarang'}</span><span>${rupiah(['confirmed', 'completed'].includes(d.status) ? d.amount_paid : due)}</span></div>
        ${Number(d.amount_refunded) ? `<div class="sum-row"><span>Dikembalikan</span><b>${rupiah(d.amount_refunded)}</b></div>` : ''}
        ${holding && due > 0 ? `<button class="btn btn-primary btn-block" type="button" data-pay>Bayar ${rupiah(due)}</button>
          <p class="xs muted" data-pay-note>${CONFIG.paymentsEnabled ? `Pembayaran diproses ${esc(CONFIG.paymentsLabel)}. Status berubah otomatis setelah pembayaran terverifikasi.` : 'Pembayaran online belum aktif di lingkungan ini.'}</p>` : ''}
        <a class="small" href="${url('saya/')}">Semua pesanan</a>
      </div></aside></div>`;

    // QR digambar di perangkat dari token (token tidak dikirim ke layanan lain)
    const qrs = [...body.querySelectorAll('[data-qr]')].filter((x) => x.dataset.qr);
    if (qrs.length) {
      const QR = await import('qrcode');
      for (const el of qrs) el.innerHTML = await QR.toString(el.dataset.qr, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
    }

    if (holding) {
      const end = new Date(d.hold_expires_at).getTime();
      const tick = () => {
        const left = Math.max(0, end - (Date.now() - skew));
        const el = $('[data-countdown]', body);
        if (el) el.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
        if (!left) { clearInterval(timer); setTimeout(load, 1500); }
      };
      tick(); timer = setInterval(tick, 1000);
    }
    // Setelah membayar, status berubah lewat webhook → muat ulang berkala sebentar
    if (params().paid && holding) setTimeout(load, 4000);
  }

  body.addEventListener('click', async (e) => {
    const pay = e.target.closest('[data-pay]');
    if (!pay) return;
    if (!CONFIG.paymentsEnabled) { toast('Pembayaran online belum aktif di lingkungan ini'); return; }
    pay.disabled = true;
    try {
      const { startPayment } = await import('../core/payments.js');
      await startPayment(id);
    } catch (err) {
      toast(err.friendly || be.friendlyError(err));
      pay.disabled = false;
    }
  });

  load();
}
