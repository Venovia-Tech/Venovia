// Halaman Masuk / Daftar — versi demo: belum ada akun sungguhan, hanya daftar akses awal.
import { $, esc, todayISO, refCode, store, fmtDate } from '../core/util.js';
import { validate, formData, modal, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';

const f = $('[data-auth]');
if (CONFIG.waitlistUrl) {
  f.outerHTML = `<a class="btn btn-primary" href="${esc(CONFIG.waitlistUrl)}" target="_blank" rel="noopener">Daftar akses awal</a>`;
} else {
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(f)) return;
    const d = formData(f);
    store.addActivity({ type: 'kontak', code: refCode('VAW'), title: 'Daftar akun (akses awal)', detail: `${d.email} · ${fmtDate(todayISO())}`, link: '', status: 'Demo — belum dikirim' });
    modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Terima kasih, ${esc(d.name)} (demo)</h2>
      <p class="muted">Pada versi live, kami mengirim tautan aktivasi akun ke ${esc(d.email)}.</p>
      ${demoNote('Pendaftaran ini')}<button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
    f.reset();
  });
}
