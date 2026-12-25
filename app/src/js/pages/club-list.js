import { $, $$, esc, img, url, params, setParams, todayISO, fmtDate } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { CLUBS, CLUB_TYPES, tableStatus } from '../data/clubs.js';
import { CITIES } from '../data/cities.js';
import { clubCard, emptyState } from '../components/cards.js';
import { CONFIG } from '../config.js';
import { liveList } from '../components/live-list.js';
import { searchClubs } from '../core/api.js';
import { mountHero } from '../components/hero.js';

// Hero: tiga tempat pilihan; kartu kecil di kanan membuka halaman tempat itu.
const HERO_IMG = { 'helios-sky': 'rooftop', 'velvet-room': 'lounge' };
async function initClubHero() {
  const root = $('[data-hero]'), thumbs = $('[data-thumbs]');
  let list = [];
  if (CONFIG.live) list = await searchClubs({ date: todayISO() }, { limit: 3 }).then((r) => r.items).catch(() => []);
  else list = ['helios-sky', 'obsidian-club', 'velvet-room'].map((id) => CLUBS.find((c) => c.id === id)).filter(Boolean);
  if (!list.length) { $('.cine-nav', root).hidden = true; thumbs.hidden = true; return; }
  thumbs.innerHTML = list.map((c, i) => `<a class="thumb" data-slide="${i}" href="${url('meja/detail.html?id=' + c.id)}"><img src="${img(c.img, 'sm')}" alt="" width="400" height="250" decoding="async"><span class="cap">${esc(c.name)}<small>${esc(c.city)}</small></span></a>`).join('');
  mountHero(root, list.map((c) => (HERO_IMG[c.id] ? { hero: HERO_IMG[c.id] } : { listing: c.img })));
}
initClubHero();

let liveQuery = '';
const live = CONFIG.live ? liveList({
  fetchPage: searchClubs, emptyMsg: 'Tidak ada meja yang cocok di tanggal ini',
  card: (c) => clubCard(c, { query: liveQuery, extra: `<div class="meta mt-1"><span class="badge ok">${c.fit} meja cocok tersedia</span></div>` }),
}) : null;
if (live) $('[data-src-badge]').textContent = 'Dari database · data contoh';

const form = $('[data-filters]');
$('#f-city').insertAdjacentHTML('beforeend', CITIES.filter((c) => CLUBS.some((x) => x.city === c.id)).map((c) => `<option>${esc(c.id)}</option>`).join(''));
$('#f-date').min = todayISO();
const typeWrap = $('[data-types]');
typeWrap.innerHTML = [['', 'Semua'], ...CLUB_TYPES.map((t) => [t.id, t.label])].map(([id, l]) => `<button type="button" class="chip" data-type="${id}" aria-pressed="false">${esc(l)}</button>`).join('');

const p = params();
let type = p.type || '';
['q', 'city', 'date', 'guests', 'budget'].forEach((k) => p[k] && form.elements[k] && (form.elements[k].value = p[k]));
if (!form.elements.date.value) form.elements.date.value = todayISO();

function render(opts) {
  const f = Object.fromEntries(new FormData(form));
  if (live) {
    const g = +f.guests || 0, date = f.date || todayISO();
    liveQuery = `&date=${date}${g ? '&guests=' + g : ''}`;
    $$('[data-type]', typeWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
    $('[data-summary]').textContent = `meja tersedia ${fmtDate(date)}${g ? ` untuk ${g} orang` : ''}`;
    live.update({ ...f, date, type }, opts);
    setParams({ ...f, type });
    return;
  }
  const q = (f.q || '').toLowerCase();
  const g = +f.guests || 0, budget = +f.budget || 0;
  const date = f.date || todayISO();
  const list = CLUBS.map((c) => {
    const fit = c.plan.tables.filter((t) => (!g || t.cap >= g) && (!budget || t.min <= budget) && tableStatus(c.id, t.id, date) !== 'booked');
    return { c, fit };
  }).filter(({ c, fit }) =>
    (!q || `${c.name} ${c.area} ${c.music}`.toLowerCase().includes(q)) &&
    (!f.city || c.city === f.city) && (!type || c.type === type) && fit.length);
  $$('[data-type]', typeWrap).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
  $('[data-count]').textContent = list.length;
  $('[data-summary]').textContent = `meja tersedia ${fmtDate(date)}${g ? ` untuk ${g} orang` : ''}`;
  $('[data-results]').innerHTML = list.length
    ? list.map(({ c, fit }) => clubCard(c, { query: `&date=${date}${g ? '&guests=' + g : ''}`, extra: `<div class="meta mt-1"><span class="badge ok">${fit.length} meja cocok tersedia</span></div>` })).join('')
    : emptyState('Tidak ada meja yang cocok di tanggal ini');
  observeReveal($('[data-results]'));
  setParams({ ...f, type });
}
document.addEventListener('input', (e) => { if (e.target.form === form) render(); });
form.addEventListener('submit', (e) => { e.preventDefault(); render({ immediate: true }); $('#hasil').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
typeWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { type = b.dataset.type; render({ immediate: true }); } });
$('[data-results]').addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) { form.reset(); form.elements.date.value = todayISO(); type = ''; render(); } });
render({ immediate: true });
