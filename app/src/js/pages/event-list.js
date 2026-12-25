import { $, $$, esc, params, setParams, todayISO } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { EVENTS, EVENT_CATS, minTicket } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { eventCard, emptyState } from '../components/cards.js';
import { CONFIG } from '../config.js';
import { liveList } from '../components/live-list.js';
import { searchEvents } from '../core/api.js';
import { mountHero } from '../components/hero.js';

mountHero($('[data-hero]'), [{ hero: 'crowd' }, { hero: 'beams' }, { hero: 'stadium' }]);

const live = CONFIG.live ? liveList({ fetchPage: searchEvents, card: eventCard, emptyMsg: 'Belum ada acara yang cocok' }) : null;
if (live) $('[data-src-badge]').textContent = 'Dari database · data contoh';

const form = $('[data-filters]');
$('#f-city').insertAdjacentHTML('beforeend', CITIES.map((c) => `<option>${esc(c.id)}</option>`).join(''));
$('#f-date').min = todayISO();
const catWrap = $('[data-cats]');
catWrap.innerHTML = [['', 'Semua'], ...EVENT_CATS.map((c) => [c.id, c.label])]
  .map(([id, l]) => `<button type="button" class="chip" data-cat="${id}" aria-pressed="false">${esc(l)}</button>`).join('');

const sorted = [...EVENTS].sort((a, b) => a.date.localeCompare(b.date));
if (live) {
  searchEvents({ sort: 'date' }, { limit: 60 })
    .then((r) => { $('[data-featured]').innerHTML = r.items.filter((e) => e.featured).slice(0, 3).map(eventCard).join(''); observeReveal($('[data-featured]')); })
    .catch(() => { $('[data-featured]').innerHTML = ''; });
} else {
  $('[data-featured]').innerHTML = sorted.filter((e) => e.featured).slice(0, 3).map(eventCard).join('');
}

const p = params();
let cat = p.cat || '';
['q', 'city', 'when', 'date', 'sort'].forEach((k) => p[k] && (form.elements[k].value = p[k]));
if (p.date && !p.when) form.elements.when.value = 'date';

function render(opts) {
  const f = Object.fromEntries(new FormData(form));
  $('[data-date-wrap]').hidden = f.when !== 'date';
  if (live) {
    const lim = f.when === 'week' ? todayISO(7) : f.when === 'month' ? todayISO(30) : null;
    const exact = f.when === 'date' && f.date ? f.date : null;
    $$('[data-cat]', catWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
    const label = EVENT_CATS.find((c) => c.id === cat)?.label;
    $('[data-summary]').textContent = [label, f.city && `di ${f.city}`, lim && (f.when === 'week' ? '7 hari ke depan' : '30 hari ke depan')].filter(Boolean).join(' · ');
    live.update({ q: f.q, city: f.city, cat, from: exact || todayISO(), to: exact || lim, sort: f.sort === 'price' ? 'price' : 'date' }, opts);
    setParams({ ...f, date: f.when === 'date' ? f.date : '', cat });
    return;
  }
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

document.addEventListener('input', (e) => { if (e.target.form === form) render(); });
form.addEventListener('submit', (e) => { e.preventDefault(); render({ immediate: true }); $('#hasil').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$$('[data-cat-link]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); cat = a.dataset.catLink; render({ immediate: true }); $('#hasil').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
catWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { cat = b.dataset.cat; render({ immediate: true }); } });
$('[data-results]').addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) { form.reset(); cat = ''; render(); } });
render({ immediate: true });
observeReveal();
