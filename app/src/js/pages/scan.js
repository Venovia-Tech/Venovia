// Pemindai check-in untuk staf mitra. Validasi 100% di server (fungsi check_in):
// QR palsu, tiket sudah dipakai, belum lunas, salah venue, atau bukan harinya → ditolak dan dicatat.
import '../core/ui.js';
import { $, esc, url } from '../core/util.js';
import { CONFIG } from '../config.js';
import { ICON } from '../core/icons.js';

const box = $('[data-scan]');
const RESULT = {
  ok: ['ok', 'Boleh masuk', 'Tiket sah. Sudah ditandai terpakai.'],
  already_used: ['warn', 'Sudah dipakai', 'QR ini sudah dipindai sebelumnya.'],
  invalid: ['warn', 'QR tidak dikenal', 'Bukan tiket VENOVIA atau QR rusak.'],
  unpaid: ['warn', 'Belum lunas', 'Pesanan ini belum dibayar.'],
  void: ['warn', 'Tiket dibatalkan', 'Tiket ini tidak berlaku lagi.'],
  wrong_venue: ['warn', 'Bukan untuk venue ini', 'Tiket terdaftar untuk venue/penyelenggara lain.'],
  not_today: ['warn', 'Bukan jadwalnya', 'Tiket berlaku untuk tanggal/jam lain.'],
};

if (!CONFIG.live) {
  box.innerHTML = `<div class="empty"><div style="width:44px;height:44px">${ICON.ticket}</div><b>Pemindai aktif setelah akun mitra aktif</b><p class="small">Versi demo belum menerbitkan tiket sah.</p><a class="btn btn-primary btn-sm" href="${url('mitra/')}">Daftarkan venue</a></div>`;
} else init();

async function init() {
  const be = await import('../core/backend.js');
  await be.requireUser();
  box.innerHTML = `<div class="card-panel stack" style="gap:14px">
      <div style="position:relative;border-radius:14px;overflow:hidden;background:#000;aspect-ratio:4/3" data-cam-wrap>
        <video data-cam playsinline muted style="width:100%;height:100%;object-fit:cover"></video>
        <div style="position:absolute;inset:18%;border:2px solid rgba(56,189,248,.8);border-radius:16px;pointer-events:none"></div>
      </div>
      <div class="row" style="gap:8px"><button class="btn btn-primary" type="button" data-start>Nyalakan kamera</button><button class="btn btn-ghost" type="button" data-stop hidden>Matikan</button></div>
      <form class="row" data-manual style="gap:8px;flex-wrap:nowrap"><label class="sr-only" for="s-code">Kode QR</label><input class="input" id="s-code" name="code" placeholder="Atau tempel kode QR di sini" autocomplete="off"><button class="btn btn-ghost" type="submit">Cek</button></form>
    </div>
    <div class="mt-3" data-result></div>
    <h2 class="mt-3" style="font-size:1.1rem">Riwayat sesi ini</h2><div class="stack mt-1" style="gap:6px" data-log><p class="small muted">Belum ada pemindaian.</p></div>`;

  const video = $('[data-cam]'), result = $('[data-result]'), log = $('[data-log]');
  let stream = null, busy = false, last = '', lastAt = 0, loopId = 0;

  async function check(token) {
    token = token.trim();
    if (!token || busy || (token === last && Date.now() - lastAt < 4000)) return;
    busy = true; last = token; lastAt = Date.now();
    try {
      const r = await be.rpc('check_in', { p_token: token, p_device: navigator.userAgent.slice(0, 120) });
      const [cls, title, sub] = RESULT[r.result] || ['warn', r.result, ''];
      result.innerHTML = `<div class="notice ${cls}" style="font-size:1rem"><b style="font-size:1.3rem">${esc(title)}</b><br>${esc(sub)}
        ${r.label ? `<div class="mt-1"><b>${esc(r.label)}</b>${r.holder ? ' · ' + esc(r.holder) : ''}${r.reference ? ' · ' + esc(r.reference) : ''}${r.guest_count && r.result === 'ok' ? ` · ${r.guest_count} tamu` : ''}</div>` : ''}</div>`;
      if (navigator.vibrate) navigator.vibrate(r.result === 'ok' ? 80 : [60, 60, 60]);
      if (log.querySelector('p')) log.innerHTML = '';
      log.insertAdjacentHTML('afterbegin', `<div class="small"><span class="badge ${cls}">${esc(title)}</span> ${esc(r.label || '')} · ${new Date().toLocaleTimeString('id-ID')}</div>`);
    } catch (err) {
      result.innerHTML = `<div class="notice warn">${esc(/FORBIDDEN/.test(err.message) ? 'Akun ini bukan staf mitra. Masuk dengan akun mitra untuk memindai.' : /RATE_LIMITED/.test(err.message) ? 'Terlalu banyak QR gagal. Tunggu 1 menit.' : err.friendly)}</div>`;
    } finally { busy = false; }
  }

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch { result.innerHTML = '<div class="notice warn">Kamera tidak bisa dibuka. Izinkan akses kamera, atau tempel kode secara manual.</div>'; return; }
    video.srcObject = stream; await video.play();
    $('[data-start]').hidden = true; $('[data-stop]').hidden = false;
    const native = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    const jsQR = native ? null : (await import('jsqr')).default;
    const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const id = ++loopId;
    const tick = async () => {
      if (id !== loopId || !stream) return;
      if (video.readyState >= 2 && !busy) {
        try {
          if (native) { const codes = await native.detect(video); if (codes[0]) await check(codes[0].rawValue); }
          else {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
            if (code?.data) await check(code.data);
          }
        } catch { /* frame berikutnya */ }
      }
      setTimeout(() => requestAnimationFrame(tick), 180);
    };
    tick();
  }
  function stop() { loopId++; stream?.getTracks().forEach((t) => t.stop()); stream = null; $('[data-start]').hidden = false; $('[data-stop]').hidden = true; }

  $('[data-start]').addEventListener('click', start);
  $('[data-stop]').addEventListener('click', stop);
  $('[data-manual]').addEventListener('submit', (e) => { e.preventDefault(); last = ''; check(e.currentTarget.elements.code.value); e.currentTarget.reset(); });
  addEventListener('pagehide', stop);
}
