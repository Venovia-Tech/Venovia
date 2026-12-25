// Beranda: identitas merek + penemuan. Tanpa mesin 3D di sini; 3D interaktif ada di halaman detail & POV.
import { $, $$, esc, img, url, todayISO, fmtDate, dateParts, rupiahShort } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES, venueTypeLabel } from '../data/venues.js';
import { CLUBS, clubTypeLabel } from '../data/clubs.js';
import { EVENTS, eventCatLabel, minTicket } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { mountHero } from '../components/hero.js';
import { mountSeatBowl } from '../components/seat-bowl.js';

// Tautan lama ke bagian yang kini ada di halaman Tentang
if (['#cara-kerja', '#akses-awal'].includes(location.hash)) location.replace(url('tentang/') + location.hash);

// ---------- 1. Hero ----------
const SLIDES = [
  { hero: 'beams', label: 'Konser & festival' },
  { hero: 'gbk', label: 'Stadion & arena' },
  { hero: 'ballroom', label: 'Ballroom hotel' },
  { hero: 'rooftop', label: 'Rooftop & lounge' },
];
mountHero($('[data-hero]'), SLIDES, { onChange: (i) => { $('[data-hero-label]').textContent = SLIDES[i].label; } });

mountSeatBowl($('[data-bowl]'));

// ---------- 2. Pencarian: Mau apa · Di mana · Kapan ----------
const form = $('[data-search]');
const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
$('#s-city').insertAdjacentHTML('beforeend', CITIES.map((c) => opt(c.id, c.id)).join(''));
const WHEN = {
  venue: [['', 'Kapan saja'], ['pick', 'Pilih tanggal…']],
  meja: [['today', 'Malam ini'], ['tomorrow', 'Besok malam'], ['weekend', 'Akhir pekan ini'], ['pick', 'Pilih tanggal…']],
  tiket: [['', 'Kapan saja'], ['weekend', 'Akhir pekan ini'], ['month', '30 hari ke depan'], ['pick', 'Pilih tanggal…']],
};
const setWhen = () => {
  $('#s-when').innerHTML = WHEN[form.elements.what.value].map(([v, l]) => opt(v, l)).join('');
  $('[data-date-sf]').hidden = true;
};
const saturday = () => { const d = new Date(); const add = (6 - d.getDay() + 7) % 7; return todayISO(add); };
form.elements.what.addEventListener('change', setWhen);
form.elements.when.addEventListener('change', () => { $('[data-date-sf]').hidden = form.elements.when.value !== 'pick'; });
$('#s-date').min = todayISO();
setWhen();
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const what = form.elements.what.value, city = form.elements.city.value, when = form.elements.when.value;
  const date = when === 'today' ? todayISO() : when === 'tomorrow' ? todayISO(1) : when === 'weekend' ? saturday() : when === 'pick' ? form.elements.date.value : '';
  const q = new URLSearchParams();
  if (city) q.set('city', city);
  if (what === 'tiket') {
    if (when === 'weekend') q.set('when', 'week');
    else if (when === 'month') q.set('when', 'month');
    else if (date) { q.set('when', 'date'); q.set('date', date); }
  } else if (date) q.set('date', date);
  const path = { meja: 'meja/', venue: 'venue/', tiket: 'acara/' }[what];
  location.href = url(path) + (q.toString() ? '?' + q : '');
});


// ---------- 3. Klub (potongan miring) & venue ----------
// pos = bagian foto yang ditonjolkan saat dipotong tinggi
const STRIP = [['obsidian-club', '86%'], ['velvet-room', '50%'], ['pulse-warehouse', '92%'], ['helios-sky', '46%']];
$('[data-clubs]').innerHTML = STRIP.map(([id, pos]) => [CLUBS.find((c) => c.id === id), pos]).filter(([c]) => c).map(([c, pos], i) => `<a class="cut" style="--i:${i}" href="${url('meja/detail.html?id=' + c.id)}">
  <img src="${img(c.img)}" srcset="${img(c.img, 'sm')} 640w, ${img(c.img)} 1600w" sizes="(max-width: 640px) 100vw, 50vw" style="object-position:${pos} 50%" alt="" loading="lazy" decoding="async" width="1600" height="1066">
  <span class="cap"><b>${esc(c.name)}</b><span>${esc(clubTypeLabel(c.type))} · ${esc(c.city)}</span></span></a>`).join('');
const byPrice = [...VENUES].sort((a, b) => b.priceFrom - a.priceFrom);
const PICK = ['ballroom', 'wedding', 'corporate'];
$('[data-venues]').innerHTML = PICK.map((t) => byPrice.find((v) => v.type === t)).filter(Boolean).map((v) => `<a class="fv-item" href="${url('venue/detail.html?id=' + v.id)}">
  <span class="ph"><img src="${img(v.img)}" srcset="${img(v.img, 'sm')} 640w, ${img(v.img)} 1600w" sizes="(max-width: 640px) 100vw, 33vw" alt="${esc(v.name)}" loading="lazy" decoding="async" width="1600" height="1066"></span>
  <span class="txt"><h3>${esc(v.name)}</h3><span class="where">${esc(venueTypeLabel(v.type))} · ${esc(v.city)}</span></span></a>`).join('');

// ---------- 4. Acara editorial ----------
const upcoming = [...EVENTS].filter((e) => e.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date));
const ED = [
  ['all', 'Semua', () => true],
  ['week', 'Akhir pekan ini', (e) => e.date >= todayISO() && e.date <= todayISO(((7 - new Date().getDay()) % 7))],
  ['month', '30 hari ke depan', (e) => e.date <= todayISO(30)],
  ['konser', 'Konser', (e) => e.cat === 'konser' || e.cat === 'festival'],
  ['olahraga', 'Olahraga', (e) => e.cat === 'olahraga'],
  ['nightlife', 'Nightlife', (e) => e.cat === 'nightlife'],
];
const edItem = (e) => { const d = dateParts(e.date); return `<a class="ed-item" href="${url('acara/detail.html?id=' + e.id)}">
  <span class="d"><b>${d.d}</b><span>${d.m}</span></span>
  <img src="${img(e.img, 'sm')}" alt="" loading="lazy" decoding="async" width="160" height="120">
  <span class="t"><b>${esc(e.title)}</b><span>${esc(eventCatLabel(e.cat))} · ${esc(e.venue)}, ${esc(e.city)}</span></span>
  <span class="p">mulai<b>${rupiahShort(minTicket(e))}</b></span></a>`; };
const edMain = (e) => `<a class="ed-main" href="${url('acara/detail.html?id=' + e.id)}">
  <img src="${img(e.img)}" alt="${esc(e.title)}" loading="lazy" decoding="async" width="1280" height="853">
  <div class="in"><div class="row" style="gap:8px"><span class="badge light">${esc(eventCatLabel(e.cat))}</span>${e.seatmap ? '<span class="badge pov">Pilih kursi + POV 3D</span>' : ''}</div>
  <h3>${esc(e.title)}</h3>
  <div class="meta"><span>${fmtDate(e.date)} · ${esc(e.time)}</span><span>${esc(e.venue)}, ${esc(e.city)}</span></div>
  <div class="row" style="justify-content:space-between"><span class="muted">mulai <b style="color:#fff;font-family:var(--font-display);font-size:1.15rem">${rupiahShort(minTicket(e))}</b></span><span class="btn btn-primary btn-sm">Beli tiket</span></div></div></a>`;
function renderEd(key) {
  const f = ED.find((x) => x[0] === key)[2];
  const list = upcoming.filter(f);
  const main = list.find((e) => e.featured && e.seatmap) || list.find((e) => e.featured) || list[0];
  const rest = list.filter((e) => e !== main).slice(0, 3);
  $('[data-events]').innerHTML = main
    ? edMain(main) + `<div class="ed-list">${rest.map(edItem).join('')}${rest.length < 3 ? `<a class="arrow-link" style="padding:12px" href="${url('acara/')}">Lihat semua acara</a>` : ''}</div>`
    : `<div class="empty" style="grid-column:1/-1"><b>Belum ada acara untuk pilihan ini</b><button class="btn btn-ghost btn-sm" data-ed="all">Tampilkan semua</button></div>`;
  observeReveal($('[data-events]'));
  $$('[data-ed-filter] [data-ed]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.ed === key)); b.setAttribute('aria-selected', String(b.dataset.ed === key)); });
}
$('[data-ed-filter]').innerHTML = ED.map(([k, l]) => `<button class="chip" role="tab" data-ed="${k}">${esc(l)}</button>`).join('');
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ed]'); if (b) renderEd(b.dataset.ed); });
renderEd('all');

// ---------- 5. Partner: siapa saja ----------
$('[data-pt-aud]').innerHTML = [['hotel', 'Hotel'], ['music', 'Klub malam'], ['dining', 'Restoran & lounge'], ['venue', 'Pemilik venue'], ['mic', 'Event organizer'], ['megaphone', 'Promotor']]
  .map(([ic, l]) => `<span>${ICON[ic]}${esc(l)}</span>`).join('');

observeReveal();
