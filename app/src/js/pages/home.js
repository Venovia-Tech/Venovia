import { $, $$, esc, url, todayISO, refCode, store, fmtDate } from '../core/util.js';
import { observeReveal, validate, formData, modal, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES } from '../data/venues.js';
import { CLUBS, TABLE_CATS, tableInsight } from '../data/clubs.js';
import { EVENTS } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { venueCard, tableCard, eventCard } from '../components/cards.js';
import { clubPlanSVG, drawCone } from '../components/plans.js';
import { mountPov, whenVisible } from '../components/pov.js';
import { CONFIG } from '../config.js';

const club = CLUBS.find((c) => c.id === 'obsidian-club');
const tbl = (id) => club.plan.tables.find((t) => t.id === id);

// ---------- 1. Pencarian: Mau apa · Di mana · Kapan ----------
const form = $('[data-search]');
const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
$('#s-city').insertAdjacentHTML('beforeend', CITIES.map((c) => opt(c.id, c.id)).join(''));
const WHEN = { meja: [['today', 'Malam ini'], ['tomorrow', 'Besok malam'], ['weekend', 'Akhir pekan ini'], ['pick', 'Pilih tanggal…']], venue: [['', 'Kapan saja'], ['pick', 'Pilih tanggal…']], tiket: [['', 'Kapan saja'], ['weekend', 'Akhir pekan ini'], ['month', '30 hari ke depan'], ['pick', 'Pilih tanggal…']] };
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

// ---------- Visual hero: denah dengan meja VIP terpilih ----------
const heroT = tbl('R2');
$('[data-hero-plan]').innerHTML = clubPlanSVG(club, '2026-01-01').replace('class="plan-svg"', 'class="plan-svg" aria-hidden="true"');
$$('[data-hero-plan] .tbl').forEach((g) => { g.removeAttribute('tabindex'); g.removeAttribute('role'); g.classList.remove('booked', 'few'); g.classList.toggle('sel', g.dataset.id === heroT.id); });
drawCone($('[data-hero-plan] .plan-svg'), heroT, club.plan.stage);
const heroIns = tableInsight(club, heroT);
$('[data-hero-info]').innerHTML = `<div><b>${esc(TABLE_CATS[heroT.cat].label)} ${heroT.id}</b><span>${heroIns.dist.toFixed(1).replace('.', ',')} m ke DJ · s/d ${heroT.cap} orang</span></div>
  <a class="btn btn-glow btn-sm" href="#coba">Lihat pandangan 3D</a>`;

// ---------- 2. Tiga layanan ----------
$('[data-services]').innerHTML = [
  ['table', 'Meja & VIP', 'Pilih meja di klub, lounge, atau rooftop dari denahnya.', 'meja/'],
  ['venue', 'Sewa venue', 'Ballroom, hall, dan ruang acara. Bandingkan lalu minta penawaran.', 'venue/'],
  ['ticket', 'Tiket acara', 'Konser, festival, dan pertandingan. Pilih kursi di peta.', 'acara/'],
].map(([ic, t, d, h]) => `<a class="service" href="${url(h)}"><span class="ic">${ICON[ic]}</span><span><b>${esc(t)}</b><span>${esc(d)}</span></span><span class="go" aria-hidden="true">→</span></a>`).join('');

// ---------- 3. Coba sendiri ----------
const choices = ['R2', 'V4', 'L4'].map(tbl);
const pick = $('[data-pov-pick]');
pick.innerHTML = choices.map((t, i) => {
  const ins = tableInsight(club, t);
  return `<button data-t="${t.id}" aria-pressed="${i === 0}"><b>${esc(TABLE_CATS[t.cat].label)} · ${t.id}</b><span>${ins.dist.toFixed(1).replace('.', ',')} m ke DJ · s/d ${t.cap} orang · min. spend Rp${(t.min / 1e6).toLocaleString('id-ID')} jt</span></button>`;
}).join('') + `<a class="arrow-link" href="${url('meja/detail.html?id=' + club.id)}" style="color:#fff">Buka denah lengkap</a>`;

const holder = $('[data-pov-home]');
let pov = null;
let current = 'R2';
const show = (id, animate = true) => {
  current = id;
  $$('button', pick).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.t === id)));
  if (!pov) return;
  const t = tbl(id);
  pov.world.select(id);
  pov.go(pov.world.eyeFor(t), animate);
  pov.info(`<b>${t.id}</b> · ${esc(TABLE_CATS[t.cat].label)}`);
};
pick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.t); });
const load = async () => {
  holder.innerHTML = '';
  pov = await mountPov(holder, { build: (s) => s.buildClub(club) });
  if (pov) setTimeout(() => show(current), 300);
};
// Di HP, 3D baru dimuat saat diketuk (hemat data & baterai)
if (matchMedia('(max-width: 640px)').matches) {
  holder.innerHTML = `<button class="pov-poster" type="button"><span class="ic">${ICON.pov}</span><b>Buka pratinjau 3D</b><span>±140 KB · ilustrasi dari denah</span></button>`;
  holder.querySelector('button').addEventListener('click', load, { once: true });
} else whenVisible(holder, load);

// ---------- 4. Populer minggu ini ----------
const POP = {
  meja: { all: 'meja/', render: () => [['obsidian-club', 'V1'], ['helios-sky', 'C3'], ['velvet-room', 'V1'], ['lantern-rooftop-jkt', 'C2']].map(([c, t]) => { const cl = CLUBS.find((x) => x.id === c); return tableCard(cl, cl.plan.tables.find((x) => x.id === t)); }).join('') },
  venue: { all: 'venue/', render: () => VENUES.slice(0, 4).map(venueCard).join('') },
  acara: { all: 'acara/', render: () => [...EVENTS].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4).map(eventCard).join('') },
};
const popTabs = $$('[data-pop-tabs] [data-k]');
const renderPop = (k) => {
  popTabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === k)));
  $('[data-pop]').innerHTML = POP[k].render();
  $('[data-pop-all]').href = url(POP[k].all);
  observeReveal($('[data-pop]'));
};
popTabs.forEach((b, i) => {
  b.addEventListener('click', () => renderPop(b.dataset.k));
  b.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const n = popTabs[(i + d + popTabs.length) % popTabs.length];
    renderPop(n.dataset.k); n.focus();
  });
});
renderPop('meja');

// ---------- 5. FAQ + akses awal ----------
$('[data-faq]').innerHTML = [
  ['Apakah saya sudah bisa memesan sekarang?', 'Belum. Ini versi demo untuk mencoba alurnya. Daftar akses awal agar kami kabari saat pemesanan nyata dibuka.'],
  ['Bagaimana cara bayar dan apakah aman?', 'Versi live memakai payment gateway berlisensi di Indonesia. VENOVIA tidak menyimpan data kartu.'],
  ['Apa itu min. spend dan deposit?', 'Min. spend adalah belanja minimal di meja selama malam itu. Deposit dibayar di muka setelah venue konfirmasi, lalu dipotong dari tagihanmu.'],
  ['Bagaimana kalau saya batal?', 'Aturan pembatalan ditentukan tiap venue dan ditampilkan sebelum kamu memesan.'],
].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');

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
