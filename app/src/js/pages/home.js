// Beranda = penemuan (marketplace). Tanpa 3D di sini: 3D ada di halaman detail.
import { $, $$, esc, img, url, todayISO, refCode, store, fmtDate, dateParts, rupiahShort } from '../core/util.js';
import { observeReveal, validate, formData, modal, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES } from '../data/venues.js';
import { CLUBS } from '../data/clubs.js';
import { EVENTS, eventCatLabel, minTicket } from '../data/events.js';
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

$('[data-search] [data-ico]').outerHTML = ICON.search;

// Kota populer (pintasan ala Fever)
const cityHref = (city) => (VENUES.some((v) => v.city === city) ? 'venue/' : CLUBS.some((c) => c.city === city) ? 'meja/' : 'acara/') + '?city=' + encodeURIComponent(city);
$('[data-popular]').insertAdjacentHTML('beforeend', CITIES.map((c) => `<a href="${url(cityHref(c.id))}">${esc(c.id)}</a>`).join(''));

// ---------- 2. Tiga pilar ----------
const PILLARS = [
  { n: '01', t: 'Sewa Venue', im: 'grand-ballsaal', h: 'venue/', p: 'Ballroom hotel, convention hall, stadion, dan ruang privat. Bandingkan kapasitas & harga, lalu minta penawaran.', tags: ['Pernikahan', 'Korporat', 'Konferensi', 'Gala'], go: 'Cari venue' },
  { n: '02', t: 'Meja & VIP', im: 'club-lounge-seating', h: 'meja/', p: 'Pilih meja di denah klub & lounge, lihat pandangan 3D-nya, lalu tahan dengan deposit yang jelas.', tags: ['Klub', 'Lounge', 'Rooftop', 'Bar'], go: 'Pesan meja' },
  { n: '03', t: 'Tiket Acara', im: 'arena-concert', h: 'acara/', p: 'Konser, festival, dan pertandingan. Pilih kategori atau kursi, cek pandangan ke panggung, dapatkan e-tiket.', tags: ['Konser', 'Festival', 'Olahraga'], go: 'Lihat acara' },
];
$('[data-pillars]').innerHTML = PILLARS.map((x) => `<a class="xp-card reveal" href="${url(x.h)}">
  <img src="${img(x.im, 'sm')}" srcset="${img(x.im, 'sm')} 640w, ${img(x.im)} 1280w" sizes="(max-width: 960px) 100vw, 40vw" alt="" loading="lazy" decoding="async" width="1280" height="853">
  <div class="in"><span class="num">${x.n}</span><h3>${esc(x.t)}</h3><p>${esc(x.p)}</p>
  <ul>${x.tags.map((g) => `<li>${esc(g)}</li>`).join('')}</ul><span class="go">${esc(x.go)}</span></div></a>`).join('');

// Kategori cepat (ala Peerspace)
const CATS = [
  ['Venue pernikahan', 'mansion-ballroom', 'venue/?type=wedding'],
  ['Ballroom', 'grand-ballroom', 'venue/?type=ballroom'],
  ['Convention hall', 'convention-exterior', 'venue/?type=convention'],
  ['Stadion & arena', 'football-stadium', 'venue/?type=stadium'],
  ['Ruang korporat', 'loft-ballroom', 'venue/?type=corporate'],
  ['Ruang privat', 'jazz-concert', 'venue/?type=private'],
  ['Klub & lounge', 'dj-booth', 'meja/'],
  ['Meja VIP', 'club-lounge-seating', 'meja/?type=club'],
  ['Konser & festival', 'festival-stage', 'acara/?cat=konser'],
  ['Olahraga', 'basketball-arena', 'acara/?cat=olahraga'],
];
$('[data-cats]').innerHTML = CATS.map(([l, im, h]) => `<a class="mk-cat" href="${url(h)}"><img src="${img(im, 'sm')}" alt="" loading="lazy" decoding="async" width="72" height="72">${esc(l)}</a>`).join('');

// ---------- 3. Venue unggulan (satu per tipe) ----------
const byPrice = [...VENUES].sort((a, b) => b.priceFrom - a.priceFrom);
$('[data-venues]').innerHTML = byPrice.filter((v, i, a) => a.findIndex((x) => x.type === v.type) === i).slice(0, 4).map(venueCard).join('');

// ---------- 4. Acara editorial (ala Fever/DICE) ----------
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
  $$('[data-ed-filter] [data-ed]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.ed === key)); b.setAttribute('aria-selected', String(b.dataset.ed === key)); });
}
$('[data-ed-filter]').innerHTML = ED.map(([k, l]) => `<button class="chip" role="tab" data-ed="${k}">${esc(l)}</button>`).join('');
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ed]'); if (b) renderEd(b.dataset.ed); });
renderEd('all');

// ---------- 5. Premium: klub & VIP ----------
$('[data-clubs]').innerHTML = CLUBS.slice(0, 4).map((c) => clubCard(c)).join('');
$('[data-prem-points]').innerHTML = [
  ['grid', 'Denah klub interaktif', 'Bedakan VIP booth, sofa, dan meja reguler, lengkap dengan status tersedia atau terpesan.'],
  ['pov', 'POV 3D dari mejamu', 'Lihat arah pandang ke DJ dan dance floor sebelum memesan. Ilustrasi, bukan foto venue.'],
  ['shield', 'Deposit & min. spend jelas', 'Semua biaya tampil sebelum kamu mengisi data. Tanpa biaya tersembunyi.'],
].map(([ic, b, t]) => `<div class="prem-point"><span class="ic">${ICON[ic]}</span><div><b>${esc(b)}</b><span>${esc(t)}</span></div></div>`).join('');

// ---------- 6. Cara kerja per peran ----------
const HOW = {
  tamu: { label: 'Untuk tamu', steps: [
    ['Cari', 'Pilih pengalaman, kota, dan tanggal. Saring berdasarkan kapasitas, harga, atau kategori.'],
    ['Lihat dulu', 'Buka galeri, denah meja atau peta kursi, lalu cek pandangan POV 3D dari posisimu.'],
    ['Pesan', 'Isi data tamu. Harga, deposit, dan ketentuan tampil lengkap sebelum konfirmasi.'],
    ['Datang', 'Tunjukkan kode QR di pintu masuk. Riwayat pesanan tersimpan di akunmu.'],
  ], foot: ['Mulai dari venue, meja, atau acara.', 'Mulai cari', '#main'] },
  venue: { label: 'Partner venue', steps: [
    ['Daftar', 'Isi profil hotel, klub, restoran, atau venue. Pilot gratis 1 bulan.'],
    ['Pasang listing', 'Unggah foto, kapasitas, paket harga, dan denah meja. Tim kami bantu siapkan POV 3D.'],
    ['Terima pesanan', 'Kelola ketersediaan, permintaan penawaran, dan reservasi dari satu dasbor.'],
    ['Check-in & laporan', 'Scan QR tamu di pintu. Komisi hanya dihitung saat tamu hadir atau acara berjalan.'],
  ], foot: ['Tanpa biaya bulanan dan tanpa biaya setup.', 'Jadi partner', 'mitra/#daftar'] },
  eo: { label: 'Penyelenggara acara', steps: [
    ['Buat acara', 'Masukkan detail acara, kategori tiket, kuota, dan peta kursi venue.'],
    ['Jual tiket', 'Tamu memilih kategori atau kursi dan melihat pandangan ke panggung sebelum membeli.'],
    ['Pantau penjualan', 'Lihat tiket terjual dan pendapatan secara langsung di dasbor penyelenggara.'],
    ['Scan di pintu', 'E-tiket ber-QR diperiksa lewat halaman scan check-in, tanpa alat tambahan.'],
  ], foot: ['Untuk EO, promotor, dan pengelola venue acara.', 'Hubungi tim partner', 'mitra/?aud=eo'] },
};
function renderHow(k) {
  const h = HOW[k];
  $('[data-how-steps]').innerHTML = h.steps.map(([b, t]) => `<div class="how-step"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  $('[data-how-foot]').innerHTML = `<span class="muted">${esc(h.foot[0])}</span><a class="arrow-link" href="${h.foot[2].startsWith('#') ? h.foot[2] : url(h.foot[2])}">${esc(h.foot[1])}</a>`;
  $$('[data-how-tabs] button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.how === k)));
}
$('[data-how-tabs]').innerHTML = Object.entries(HOW).map(([k, h]) => `<button role="tab" data-how="${k}">${esc(h.label)}</button>`).join('');
$('[data-how-tabs]').addEventListener('click', (e) => { const b = e.target.closest('[data-how]'); if (b) renderHow(b.dataset.how); });
renderHow('tamu');

// ---------- 7. Partner: siapa saja ----------
$('[data-pt-aud]').innerHTML = [['hotel', 'Hotel'], ['music', 'Klub malam'], ['dining', 'Restoran & lounge'], ['venue', 'Pemilik venue'], ['mic', 'Event organizer'], ['megaphone', 'Promotor']]
  .map(([ic, l]) => `<span>${ICON[ic]}${esc(l)}</span>`).join('');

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
