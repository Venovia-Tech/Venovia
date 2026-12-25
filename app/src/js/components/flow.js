// Penunjuk langkah pemesanan (tanggal/tiket → denah → 3D → data). Hanya menampilkan status; tidak mengubah alur.
import { $, $$ } from '../core/util.js';

export function setFlow(doneCount) {
  const nav = $('[data-flow]');
  if (!nav) return;
  $$('li', nav).forEach((li, i) => {
    li.className = i < doneCount ? 'done' : i === doneCount ? 'now' : '';
    const a = $('a', li);
    if (i === doneCount) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
  });
}

// Isi panel berganti dengan gerak halus
export function swap(el) {
  el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
}
