import { $, $$, esc, params, setParams, todayISO } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { VENUES, VENUE_TYPES } from '../data/venues.js';
import { CITIES } from '../data/cities.js';
import { venueCard, emptyState } from '../components/cards.js';

const form = $('[data-filters]');
$('#f-city').insertAdjacentHTML('beforeend', CITIES.map((c) => `<option>${esc(c.id)}</option>`).join(''));
$('#f-date').min = todayISO();
const typeWrap = $('[data-types]');
typeWrap.innerHTML = [['', 'Semua jenis'], ...VENUE_TYPES.map((t) => [t.id, t.label])]
  .map(([id, l]) => `<button type="button" class="chip" data-type="${id}" aria-pressed="false">${esc(l)}</button>`).join('');

const p = params();
let type = p.type || '';
let kind = p.kind || '';
['q', 'city', 'date', 'guests', 'sort'].forEach((k) => p[k] && (form.elements[k].value = p[k]));

const respHours = (v) => parseInt(v.response.replace(/\D/g, ''), 10) * (v.response.includes('hari') ? 24 : 1);

function render() {
  const f = Object.fromEntries(new FormData(form));
  const q = (f.q || '').toLowerCase();
  const g = +f.guests || 0;
  const list = VENUES.filter((v) =>
    (!q || `${v.name} ${v.area} ${v.city}`.toLowerCase().includes(q)) &&
    (!f.city || v.city === f.city) &&
    (!type || v.type === type) &&
    (!kind || v.kinds.includes(kind)) &&
    (!g || v.standing >= g));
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

form.addEventListener('input', render);
form.addEventListener('submit', (e) => { e.preventDefault(); render(); });
typeWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { type = b.dataset.type; render(); } });
$('[data-results]').addEventListener('click', (e) => {
  if (!e.target.closest('[data-reset]')) return;
  form.reset(); type = ''; kind = '';
  render();
});
render();
