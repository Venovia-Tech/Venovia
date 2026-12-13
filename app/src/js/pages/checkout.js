import { $, esc, url, params, rupiah, fmtDate, refCode, store, session } from '../core/util.js';
import { validate, formData, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { findEvent } from '../data/events.js';
import { CONFIG } from '../config.js';

// Mode live: checkout terjadi di server (tiket ditahan) lalu lanjut di halaman detail pesanan.
if (CONFIG.live) location.replace(url('saya/#pesanan'));

const body = $('[data-body]');
let order = null;
try { order = JSON.parse(session.get('venovia.order') || params().o || 'null'); } catch { order = null; }
const ev = order && findEvent(order.eventId);

function empty(title, text) {
  $('[data-hold]').hidden = true;
  body.innerHTML = `<div class="empty"><div style="width:48px;height:48px">${ICON.ticket}</div><b>${esc(title)}</b><p class="small">${esc(text)}</p><a class="btn btn-primary btn-sm" href="${ev ? url('acara/detail.html?id=' + ev.id) : url('acara/')}">${ev ? 'Pilih tiket lagi' : 'Lihat acara'}</a></div>`;
}

if (!order || !ev || !order.items?.length) empty('Belum ada pesanan', 'Pilih acara dan tiket terlebih dahulu.');
else if (Date.now() > order.expires) { session.del('venovia.order'); empty('Waktu penahanan habis', 'Kursi sudah dilepas kembali. Silakan pilih ulang.'); }
else render();

function render() {
  const n = order.items.reduce((a, i) => a + i.qty, 0);
  const sub = order.items.reduce((a, i) => a + i.price * i.qty, 0);
  const tot = sub + order.fee * n;
  body.innerHTML = `<div class="detail-layout">
    <form class="stack" style="gap:28px" data-form novalidate>
      <div class="notice"><b>Versi demo.</b> Halaman ini menunjukkan alur checkout. Tidak ada pembayaran yang diproses dan tidak ada e-ticket sah yang diterbitkan.</div>
      <fieldset class="stack" style="border:0;padding:0;margin:0;gap:14px">
        <legend><h2 style="font-size:1.3rem">1. Data pemesan</h2></legend>
        <div class="form-grid">
          <div class="field"><label for="c-name">Nama lengkap (sesuai identitas)</label><input class="input" id="c-name" name="name" autocomplete="name" data-req="Isi nama lengkap"><span class="err"></span></div>
          <div class="field"><label for="c-email">Email (e-ticket dikirim ke sini)</label><input class="input" id="c-email" name="email" type="email" autocomplete="email" data-req="Isi email"><span class="err"></span></div>
          <div class="field"><label for="c-wa">Nomor WhatsApp</label><input class="input" id="c-wa" name="whatsapp" inputmode="tel" autocomplete="tel" placeholder="0812…" data-req="Isi nomor WhatsApp" data-phone><span class="err"></span></div>
        </div>
      </fieldset>
      <fieldset class="stack" style="border:0;padding:0;margin:0;gap:12px">
        <legend><h2 style="font-size:1.3rem">2. Metode pembayaran</h2></legend>
        <p class="small muted">Belum terhubung ke payment gateway. Pilihan di bawah hanya contoh tampilan.</p>
        <div class="grid grid-2" style="gap:10px">
          ${[['va', 'Virtual account bank'], ['qris', 'QRIS'], ['ewallet', 'E-wallet'], ['card', 'Kartu kredit/debit']].map(([v, l], i) =>
            `<label class="check card-panel" style="padding:14px 16px"><input type="radio" name="pay" value="${v}" ${i === 0 ? 'checked' : ''}><span><b>${l}</b><br><span class="xs muted">Demo · tidak aktif</span></span></label>`).join('')}
        </div>
      </fieldset>
      <label class="check"><input type="checkbox" name="agree" data-req="Centang untuk melanjutkan"><span>Saya menyetujui ketentuan tiket dan memahami bahwa ini <b>pesanan demo</b> tanpa pembayaran.<span class="err" style="display:block"></span></span></label>
      <button class="btn btn-primary" type="submit" style="justify-self:start">Buat pesanan demo</button>
    </form>
    <aside class="sticky"><div class="booking-card">
      <b>${esc(ev.title)}</b>
      <span class="small muted">${fmtDate(ev.date)} · ${esc(ev.time)} · ${esc(ev.venue)}, ${esc(ev.city)}</span>
      ${order.items.map((i) => `<div class="sum-row"><span>${i.qty}× ${esc(i.label)}${i.seats.length ? `<br><span class="xs muted">Kursi ${i.seats.map(esc).join(', ')}</span>` : ''}</span><b>${rupiah(i.price * i.qty)}</b></div>`).join('')}
      <div class="sum-row"><span class="muted">Biaya layanan (contoh)</span><span>${rupiah(order.fee * n)}</span></div>
      <div class="sum-row total"><span>Total</span><span>${rupiah(tot)}</span></div>
      <a class="small" href="${url('acara/detail.html?id=' + ev.id)}">Ubah tiket</a>
    </div></aside>
  </div>`;

  $('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validate(form)) return;
    const d = formData(form);
    const code = refCode('VTK');
    const seats = order.items.flatMap((i) => i.seats);
    store.addActivity({ type: 'tiket', code, title: ev.title, detail: `${n} tiket · ${rupiah(tot)}${seats.length ? ' · kursi ' + seats.join(', ') : ''}`, link: `acara/detail.html?id=${ev.id}`, status: 'Demo — tidak dibayar' });
    session.del('venovia.order');
    clearInterval(timer);
    $('[data-hold]').hidden = true;
    body.innerHTML = `<div class="card-panel stack" style="max-width:640px;margin:0 auto;gap:16px;text-align:left">
      <div class="success-ic">${ICON.check}</div>
      <h2 style="font-size:1.6rem">Pesanan demo dibuat</h2>
      <p class="muted">Tidak ada pembayaran yang ditarik dan <b>belum ada e-ticket sah</b>. Pada versi live, setelah pembayaran terverifikasi, e-ticket dengan kode unik dikirim ke ${esc(d.email)}.</p>
      <div><span class="xs muted">Kode referensi demo</span><br><span class="ref-code">${code}</span></div>
      <div class="sum-row"><span>${esc(ev.title)}</span><b>${n} tiket</b></div>
      ${seats.length ? `<div class="sum-row"><span>Kursi</span><b>${seats.map(esc).join(', ')}</b></div>` : ''}
      <div class="sum-row total"><span>Total (tidak ditagih)</span><span>${rupiah(tot)}</span></div>
      ${demoNote('Pesanan ini')}
      <div class="row"><a class="btn btn-primary" href="${url('saya/')}">Lihat aktivitas saya</a><a class="btn btn-ghost" href="${url('acara/')}">Cari acara lain</a></div>
    </div>`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

// Penahanan kursi 10 menit (simulasi di browser; versi live dikunci di server)
const timer = order && ev ? setInterval(tick, 1000) : null;
function tick() {
  const left = Math.max(0, order.expires - Date.now());
  const el = $('[data-timer]');
  if (el) el.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
  if (!left) { clearInterval(timer); session.del('venovia.order'); empty('Waktu penahanan habis', 'Kursi sudah dilepas kembali. Silakan pilih ulang.'); }
}
if (timer) tick();
