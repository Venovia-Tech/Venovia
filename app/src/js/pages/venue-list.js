import { $, $$, esc, params, setParams, todayISO } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { VENUES, VENUE_TYPES } from '../data/venues.js';
import { CITIES } from '../data/cities.js';
import { venueCard, emptyState } from '../components/cards.js';
import { CONFIG } from '../config.js';
import { liveList } from '../components/live-list.js';
import { searchVenues } from '../core/api.js';
import { mountHero } from '../components/hero.js';

mountHero($('[data-hero]'), [{ hero: 'ballroom' }, { hero: 'golden' }, { hero: 'gbk' }]);

const live = CONFIG.live ? liveList({ fetchPage: searchVenues, card: venueCard, emptyMsg: 'Belum ada venue yang cocok' }) : null;
if (live) $('[data-src-badge]').textContent = 'Dari database · data contoh';

const form = $('[data-filters]');
$('#f-city').insertAdjacentHTML('beforeend', CITIES.map((c) => `<option>${esc(c.id)}</option>`).join(''));
$('#f-date').min = todayISO();
const typeWrap = $('[data-types]');
typeWrap.innerHTML = [['', 'Semua jenis'], ...VENUE_TYPES.map((t) => [t.id, t.label])]
  .map(([id, l]) => `<button type="button" class="chip" data-type="${id}" aria-pressed="false">${esc(l)}</button>`).join('');

const p = params();
let type = p.type || '';
let kind = p.kind || '';
['q', 'city', 'date', 'guests', 'priceMax', 'sort'].forEach((k) => p[k] && (form.elements[k].value = p[k]));

const respHours = (v) => parseInt(v.response.replace(/\D/g, ''), 10) * (v.response.includes('hari') ? 24 : 1);

function render(opts) {
  const f = Object.fromEntries(new FormData(form));
  if (live) {
    $$('[data-type]', typeWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
    $('[data-summary]').textContent = [kind && `untuk ${kind}`, f.city && `di ${f.city}`, +f.guests && `muat ≥ ${f.guests} tamu`, f.date && 'tersedia di tanggal itu'].filter(Boolean).join(' · ');
    live.update({ ...f, type, kind, sort: f.sort === 'resp' ? '' : f.sort }, opts);
    setParams({ ...f, type, kind });
    return;
  }
  const q = (f.q || '').toLowerCase();
  const g = +f.guests || 0;
  const list = VENUES.filter((v) =>
    (!q || `${v.name} ${v.area} ${v.city}`.toLowerCase().includes(q)) &&
    (!f.city || v.city === f.city) &&
    (!type || v.type === type) &&
    (!kind || v.kinds.includes(kind)) &&
    (!g || v.standing >= g) &&
    (!+f.priceMax || v.priceFrom <= +f.priceMax));
  if (f.sort === 'price') list.sort((a, b) => a.priceFrom - b.priceFrom);
  if (f.sort === 'cap') list.sort((a, b) => b.standing - a.standing);
  if (f.sort === 'resp') list.sort((a, b) => respHours(a) - respHours(b));
  $$('[data-type]', typeWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
  $('[data-count]').textContent = list.length;
  $('[data-summary]').textContent = [kind && `untuk ${kind}`, f.city && `di ${f.city}`, g && `muat ≥ ${g} tamu`].filter(Boolean).join(' · ');
  $('[data-results]').innerHTML = list.length ? list.map(venueCard).join('') : emptyState('Belum ada venue yang cocok');
  observeReveal($('[data-results]'));
  setParams({ ...f, type, kind });
}

document.addEventListener('input', (e) => { if (e.target.form === form) render(); });
form.addEventListener('submit', (e) => { e.preventDefault(); render({ immediate: true }); $('#hasil').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
typeWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { type = b.dataset.type; render({ immediate: true }); } });
$('[data-results]').addEventListener('click', (e) => {
  if (!e.target.closest('[data-reset]')) return;
  form.reset(); type = ''; kind = '';
  render();
});
render({ immediate: true });
