import { $, esc, url, store, LOCALE } from '../core/util.js';
import { toast, observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES } from '../data/venues.js';
import { CLUBS } from '../data/clubs.js';
import { EVENTS } from '../data/events.js';
import { venueCard, clubCard, eventCard } from '../components/cards.js';
import { CONFIG } from '../config.js';

const TYPE = { venue: ['venue', 'Penawaran venue'], meja: ['table', 'Reservasi meja'], tiket: ['ticket', 'Pesanan tiket'], mitra: ['chart', 'Pendaftaran mitra'], kontak: ['chat', 'Pesan'] };

function render() {
  const s = store.get();
  $('[data-acts]').innerHTML = s.activity.length
    ? s.activity.map((a) => {
      const [ic, label] = TYPE[a.type] || ['layers', 'Aktivitas'];
      const when = new Date(a.at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
      return `<div class="card-panel row" style="gap:16px;padding:16px 18px;flex-wrap:nowrap;align-items:flex-start">
        <span style="width:40px;height:40px;border-radius:12px;background:var(--bg-soft);display:grid;place-items:center;flex:none"><span style="width:20px;height:20px">${ICON[ic]}</span></span>
        <div style="flex:1;min-width:0"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(a.title)}</b><span class="badge demo">${esc(a.status || 'Demo')}</span></div>
          <div class="small muted">${esc(label)} · ${esc(a.detail || '')}</div>
          <div class="xs muted">Kode ${esc(a.code)} · ${esc(when)}${a.link ? ` · <a class="link" href="${url(a.link)}">Buka lagi</a>` : ''}</div></div></div>`;
    }).join('')
    : `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><b>Belum ada aktivitas</b><p class="small">Coba ajukan penawaran venue, reservasi meja, atau pesan tiket.</p><div class="row" style="justify-content:center"><a class="btn btn-primary btn-sm" href="${url('meja/')}">Pesan meja</a><a class="btn btn-ghost btn-sm" href="${url('acara/')}">Cari acara</a></div></div>`;

  const favs = s.favs.map((id) => {
    const v = VENUES.find((x) => x.id === id); if (v) return venueCard(v);
    const c = CLUBS.find((x) => x.id === id); if (c) return clubCard(c);
    const e = EVENTS.find((x) => x.id === id); if (e) return eventCard(e);
    return '';
  }).filter(Boolean);
  $('[data-favs]').innerHTML = favs.length ? favs.join('') : '<p class="muted small" style="grid-column:1/-1">Belum ada favorit. Ketuk ikon hati di kartu venue, klub, atau acara.</p>';
  observeReveal($('[data-favs]'));
}

if (CONFIG.live) {
  import('./me-live.js').then((m) => m.init());
} else {
$('[data-clear]').addEventListener('click', () => {
  store.set({ activity: [], favs: [] });
  render();
  toast('Data demo di perangkat ini sudah dihapus');
});
render();
}
