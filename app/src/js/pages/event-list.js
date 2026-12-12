import { $, $$, esc, params, setParams, todayISO } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { EVENTS, EVENT_CATS, minTicket } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { eventCard, emptyState } from '../components/cards.js';

const form = $('[data-filters]');
$('#f-city').insertAdjacentHTML('beforeend', CITIES.map((c) => `<option>${esc(c.id)}</option>`).join(''));
$('#f-date').min = todayISO();
const catWrap = $('[data-cats]');
catWrap.innerHTML = [['', 'Semua'], ...EVENT_CATS.map((c) => [c.id, c.label])]
  .map(([id, l]) => `<button type="button" class="chip" data-cat="${id}" aria-pressed="false">${esc(l)}</button>`).join('');

const sorted = [...EVENTS].sort((a, b) => a.date.localeCompare(b.date));
$('[data-featured]').innerHTML = sorted.filter((e) => e.featured).slice(0, 3).map(eventCard).join('');

const p = params();
let cat = p.cat || '';
['q', 'city', 'when', 'date', 'sort'].forEach((k) => p[k] && (form.elements[k].value = p[k]));
if (p.date && !p.when) form.elements.when.value = 'date';

function render() {
  const f = Object.fromEntries(new FormData(form));
  $('[data-date-wrap]').hidden = f.when !== 'date';
  const q = (f.q || '').toLowerCase();
  const today = todayISO();
  const limit = f.when === 'week' ? todayISO(7) : f.when === 'month' ? todayISO(30) : null;
  const list = sorted.filter((e) =>
    (!q || `${e.title} ${e.artist} ${e.venue} ${e.city}`.toLowerCase().includes(q)) &&
    (!f.city || e.city === f.city) &&
    (!cat || e.cat === cat) &&
    e.date >= today &&
    (!limit || e.date <= limit) &&
    (f.when !== 'date' || !f.date || e.date === f.date));
  if (f.sort === 'price') list.sort((a, b) => minTicket(a) - minTicket(b));
  $$('[data-cat]', catWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
  $('[data-count]').textContent = list.length;
  const label = EVENT_CATS.find((c) => c.id === cat)?.label;
  $('[data-summary]').textContent = [label, f.city && `di ${f.city}`, limit && (f.when === 'week' ? '7 hari ke depan' : '30 hari ke depan')].filter(Boolean).join(' · ');
  $('[data-results]').innerHTML = list.length ? list.map(eventCard).join('') : emptyState('Belum ada acara yang cocok', 'Tampilkan semua acara');
  observeReveal($('[data-results]'));
  setParams({ ...f, date: f.when === 'date' ? f.date : '', cat });
}

form.addEventListener('input', render);
form.addEventListener('submit', (e) => { e.preventDefault(); render(); });
catWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { cat = b.dataset.cat; render(); } });
$('[data-results]').addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) { form.reset(); cat = ''; render(); } });
render();
observeReveal();
