// Halaman simulasi pembayaran (hanya staging). Server menolak bila simulator tidak diaktifkan.
import '../core/ui.js';
import { $, esc, params, rupiah, url } from '../core/util.js';
import { CONFIG } from '../config.js';

const box = $('[data-sim]');
const p = params();
if (!CONFIG.live) box.innerHTML = '<p class="muted">Tidak tersedia di versi demo.</p>';
else init();

async function init() {
  const be = await import('../core/backend.js');
  await be.requireUser();
  box.innerHTML = `<div class="sum-row"><span>Pesanan</span><b>${esc(p.ref || '')}</b></div>
    <div class="sum-row total"><span>Jumlah</span><span>${rupiah(Number(p.amount || 0))}</span></div>
    <button class="btn btn-primary btn-block" type="button" data-out="PAID">Bayar (simulasi berhasil)</button>
    <button class="btn btn-ghost btn-block" type="button" data-out="FAILED">Simulasikan gagal</button>`;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-out]'); if (!b) return;
    box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    const sb = await be.getClient();
    const { data, error } = await sb.functions.invoke('payments-simulate', { body: { external_id: p.ext, outcome: b.dataset.out } });
    if (error || !data?.result) { box.insertAdjacentHTML('beforeend', '<div class="notice warn">Simulasi ditolak server.</div>'); return; }
    const back = p.back && p.back.startsWith(location.origin) ? p.back : url('saya/#pesanan');
    location.assign(back);
  });
}
