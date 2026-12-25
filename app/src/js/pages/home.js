// Beranda: identitas merek + penemuan. Tanpa mesin 3D di sini; 3D interaktif ada di halaman detail & POV.
import { $, $$, esc, img, url, ROOT, todayISO, fmtDate, dateParts, rupiahShort } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { MOTION_OK } from '../core/motion.js';
import { ICON } from '../core/icons.js';
import { VENUES, venueTypeLabel } from '../data/venues.js';
import { CLUBS, TABLE_CATS, tableInsight } from '../data/clubs.js';
import { EVENTS, eventCatLabel, minTicket } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { mountHero, thumbButton } from '../components/hero.js';
import { mountSeatBowl } from '../components/seat-bowl.js';
import { clubPlanSVG, drawCone } from '../components/plans.js';

// Tautan lama ke bagian yang kini ada di halaman Tentang
if (['#cara-kerja', '#akses-awal'].includes(location.hash)) location.replace(url('tentang/') + location.hash);

// ---------- 1. Hero ----------
const SLIDES = [
  { hero: 'beams', label: 'Konser & festival' },
  { hero: 'gbk', label: 'Stadion & arena' },
  { hero: 'ballroom', label: 'Ballroom hotel' },
  { hero: 'rooftop', label: 'Rooftop & lounge' },
];
$('[data-thumbs]').innerHTML = SLIDES.slice(1).map((s, i) => thumbButton(i + 1, `${ROOT}img/hero/${s.hero}-t.webp`, s.label)).join('');
mountHero($('[data-hero]'), SLIDES, { onChange: (i) => { $('[data-hero-label]').textContent = SLIDES[i].label; } });

mountSeatBowl($('[data-bowl]'));

// Pilar pertama dibuka lewat huruf O (hanya bila animasi boleh berjalan dan layar cukup tinggi)
const portal = $('[data-portal]');
if (MOTION_OK && matchMedia('(min-height: 541px)').matches) portal.classList.add('portal');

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


// Kota populer (pintasan ala Fever)
const cityHref = (city) => (VENUES.some((v) => v.city === city) ? 'venue/' : CLUBS.some((c) => c.city === city) ? 'meja/' : 'acara/') + '?city=' + encodeURIComponent(city);
$('[data-popular]').insertAdjacentHTML('beforeend', CITIES.map((c) => `<a href="${url(cityHref(c.id))}">${esc(c.id)}</a>`).join(''));

// ---------- 3. Venue pilihan (satu per tipe) ----------
const first = (t) => t.split(/(?<=[.!?])\s/)[0];
const byPrice = [...VENUES].sort((a, b) => b.priceFrom - a.priceFrom);
const PICK = ['ballroom', 'corporate', 'wedding', 'stadium'];
$('[data-venues]').innerHTML = PICK.map((t) => byPrice.find((v) => v.type === t)).filter(Boolean).map((v) => `<a class="fv-item" href="${url('venue/detail.html?id=' + v.id)}">
  <span class="ph"><img src="${img(v.img)}" srcset="${img(v.img, 'sm')} 640w, ${img(v.img)} 1600w" sizes="(max-width: 640px) 100vw, 58vw" alt="${esc(v.name)}" loading="lazy" decoding="async" width="1600" height="1066"></span>
  <span class="txt"><span class="where">${esc(venueTypeLabel(v.type))} · ${esc(v.city)}</span><h3>${esc(v.name)}</h3><p>${esc(first(v.desc))}</p>
  <span class="go-red"><i>${ICON.right}</i><span data-no-i18n>Explore Venue</span></span></span></a>`).join('');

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
  const rest = list.filter((e) => e !== main).slice(0, 4);
  $('[data-events]').innerHTML = main
    ? edMain(main) + `<div class="ed-list">${rest.map(edItem).join('')}${rest.length < 4 ? `<a class="arrow-link" style="padding:12px" href="${url('acara/')}">Lihat semua acara</a>` : ''}</div>`
    : `<div class="empty" style="grid-column:1/-1"><b>Belum ada acara untuk pilihan ini</b><button class="btn btn-ghost btn-sm" data-ed="all">Tampilkan semua</button></div>`;
  observeReveal($('[data-events]'));
  $$('[data-ed-filter] [data-ed]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.ed === key)); b.setAttribute('aria-selected', String(b.dataset.ed === key)); });
}
$('[data-ed-filter]').innerHTML = ED.map(([k, l]) => `<button class="chip" role="tab" data-ed="${k}">${esc(l)}</button>`).join('');
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ed]'); if (b) renderEd(b.dataset.ed); });
renderEd('all');

// ---------- 5. Promo POV 3D ----------
// Gambar adalah hasil render mesin 3D situs ini dari meja yang sama dengan denah (scripts/render-pov.mjs).
const club = CLUBS.find((c) => c.id === 'obsidian-club');
const PEEK = ['V1', 'R2', 'B2'].map((id) => club.plan.tables.find((t) => t.id === id));
const view = $('[data-peek-view]'), plan = $('[data-peek-plan]'), tabs = $('[data-peek-tabs]');
view.insertAdjacentHTML('afterbegin', PEEK.map((t) => `<img src="${ROOT}img/pov/${t.id}.webp" alt="Pratinjau 3D dari meja ${t.id}" loading="lazy" decoding="async" width="1200" height="750">`).join(''));
plan.innerHTML = clubPlanSVG(club, todayISO());
$$('.tbl', plan).forEach((g) => { g.removeAttribute('tabindex'); g.removeAttribute('role'); });
tabs.innerHTML = PEEK.map((t, i) => `<button class="chip" type="button" data-peek-i="${i}">${esc(TABLE_CATS[t.cat].label)} · ${tableInsight(club, t).dist.toFixed(1)} m ke DJ</button>`).join('') + '<small class="small">Hasil render 3D, bukan foto venue</small>';
let peek = -1, peekTimer;
function showPeek(i) {
  peek = i;
  $$('img', view).forEach((im, k) => im.classList.toggle('on', k === i));
  $$('.tbl', plan).forEach((g) => g.classList.toggle('sel', g.dataset.id === PEEK[i].id));
  drawCone($('svg', plan), PEEK[i], club.plan.stage);
  $$('[data-peek-i]', tabs).forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
}
showPeek(0);
tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-peek-i]'); if (b) { clearInterval(peekTimer); showPeek(+b.dataset.peekI); } });
if (MOTION_OK) new IntersectionObserver(([e]) => {
  clearInterval(peekTimer);
  if (e.isIntersecting && !tabs.dataset.used) peekTimer = setInterval(() => showPeek((peek + 1) % PEEK.length), 4200);
}, { threshold: 0.4 }).observe(view);
tabs.addEventListener('click', () => { tabs.dataset.used = '1'; });

// ---------- 6. Partner: siapa saja ----------
$('[data-pt-aud]').innerHTML = [['hotel', 'Hotel'], ['music', 'Klub malam'], ['dining', 'Restoran & lounge'], ['venue', 'Pemilik venue'], ['mic', 'Event organizer'], ['megaphone', 'Promotor']]
  .map(([ic, l]) => `<span>${ICON[ic]}${esc(l)}</span>`).join('');

observeReveal();

// Adegan gulir (GSAP) dimuat setelah halaman siap, supaya tidak memperlambat tampilan pertama.
if (MOTION_OK) addEventListener('load', () => setTimeout(() => import('./home-scenes.js').then((m) => m.initScenes()).catch(() => portal.classList.remove('portal')), 60));
