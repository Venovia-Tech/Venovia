// Beranda = penemuan (marketplace). Tanpa 3D di sini: 3D ada di halaman detail.
import { $, esc, img, url, todayISO, refCode, store, fmtDate } from '../core/util.js';
import { observeReveal, validate, formData, modal, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES } from '../data/venues.js';
import { CLUBS } from '../data/clubs.js';
import { EVENTS } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { venueCard, clubCard, eventCard } from '../components/cards.js';
import { CONFIG } from '../config.js';

// ---------- 1. Pencarian: Mau apa · Di mana · Kapan ----------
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

// Akses cepat ke tiga layanan
$('[data-pillars]').innerHTML = [
  ['venue', 'Sewa Venue', 'venue/'],
  ['table', 'Meja & VIP', 'meja/'],
  ['ticket', 'Tiket Acara', 'acara/'],
].map(([ic, t, h]) => `<a href="${url(h)}"><span class="ic">${ICON[ic]}</span>${esc(t)}</a>`).join('');

// ---------- 2. Kategori ----------
const CATS = [
  ['Venue pernikahan', 'mansion-ballroom', 'venue/?type=wedding'],
  ['Ballroom', 'grand-ballroom', 'venue/?type=ballroom'],
  ['Convention hall', 'convention-exterior', 'venue/?type=convention'],
  ['Stadion & arena', 'football-stadium', 'venue/?type=stadium'],
  ['Ruang acara korporat', 'loft-ballroom', 'venue/?type=corporate'],
  ['Ruang privat', 'jazz-concert', 'venue/?type=private'],
  ['Klub & lounge', 'dj-booth', 'meja/'],
  ['Meja VIP', 'club-lounge-seating', 'meja/?type=club'],
  ['Konser & festival', 'arena-concert', 'acara/?cat=konser'],
  ['Pertandingan olahraga', 'basketball-arena', 'acara/?cat=olahraga'],
];
$('[data-cats]').innerHTML = CATS.map(([l, im, h]) => `<a class="mk-cat reveal" href="${url(h)}">
  <img src="${img(im, 'sm')}" alt="" loading="lazy" decoding="async" width="640" height="480"><span>${esc(l)}</span></a>`).join('');

// ---------- 3–5. Listing ----------
const byPrice = [...VENUES].sort((a, b) => b.priceFrom - a.priceFrom);
$('[data-venues]').innerHTML = byPrice.filter((v, i, a) => a.findIndex((x) => x.type === v.type) === i).slice(0, 4).map(venueCard).join('');
$('[data-clubs]').innerHTML = CLUBS.slice(0, 4).map((c) => clubCard(c)).join('');
$('[data-events]').innerHTML = [...EVENTS].filter((e) => e.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4).map(eventCard).join('');

// ---------- 6. Destinasi ----------
const count = (city) => VENUES.filter((v) => v.city === city).length + CLUBS.filter((c) => c.city === city).length + EVENTS.filter((e) => e.city === city).length;
const cityHref = (city) => (VENUES.some((v) => v.city === city) ? 'venue/' : CLUBS.some((c) => c.city === city) ? 'meja/' : 'acara/') + '?city=' + encodeURIComponent(city);
$('[data-cities]').innerHTML = CITIES.map((c) => `<a class="mk-city reveal" href="${url(cityHref(c.id))}">
  <img src="${img(c.img, 'sm')}" alt="" loading="lazy" decoding="async" width="640" height="480">
  <span><b>${esc(c.id)}</b><small>${esc(c.tag)} · ${count(c.id)} tempat &amp; acara</small></span></a>`).join('');

// ---------- 7. Akses awal ----------
const wl = $('[data-waitlist]');
if (CONFIG.waitlistUrl) {
  wl.outerHTML = `<a class="btn btn-primary" href="${esc(CONFIG.waitlistUrl)}" target="_blank" rel="noopener" style="justify-self:start">Daftar akses awal</a>`;
} else {
  wl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(wl)) return;
    const d = formData(wl);
    const code = refCode('VAW');
    store.addActivity({ type: 'kontak', code, title: 'Daftar akses awal', detail: `${d.want} · ${fmtDate(todayISO())}`, link: '', status: 'Demo — belum dikirim' });
    modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Terima kasih, ${esc(d.name)} (demo)</h2>
      <p class="muted">Pada versi live, kami mengabari ${esc(d.whatsapp)} saat pemesanan nyata dibuka.</p>
      ${demoNote('Pendaftaran ini')}<button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
    wl.reset();
  });
}
observeReveal();
