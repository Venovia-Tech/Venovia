import { $, $$, esc, img, url, todayISO } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES, EVENT_KINDS } from '../data/venues.js';
import { CLUBS, CLUB_TYPES, TABLE_CATS, tableInsight } from '../data/clubs.js';
import { EVENTS, EVENT_CATS } from '../data/events.js';
import { CITIES } from '../data/cities.js';
import { venueCard, tableCard, eventCard } from '../components/cards.js';
import { mountPov, whenVisible } from '../components/pov.js';

// ---------- Pencarian bertab ----------
const tabs = { venue: ['venue', 'Sewa Venue'], meja: ['table', 'Meja & VIP'], acara: ['ticket', 'Acara & Tiket'] };
$$('[data-tab]').forEach((b) => (b.innerHTML = ICON[tabs[b.dataset.tab][0]] + esc(tabs[b.dataset.tab][1])));
const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
$('#hv-kind').insertAdjacentHTML('beforeend', EVENT_KINDS.map((k) => opt(k, k)).join(''));
['#hv-city', '#hm-city', '#ha-city'].forEach((s) => $(s).insertAdjacentHTML('beforeend', CITIES.map((c) => opt(c.id, c.id)).join('')));
$('#hm-type').insertAdjacentHTML('beforeend', CLUB_TYPES.map((t) => opt(t.id, t.label)).join(''));
$('#ha-cat').insertAdjacentHTML('beforeend', EVENT_CATS.map((c) => opt(c.id, c.label)).join(''));
$$('input[type=date]').forEach((i) => (i.min = todayISO()));
$('#hm-date').value = todayISO();

const tabBtns = $$('[data-tab]');
const select = (b, focus) => {
  tabBtns.forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  $$('[data-panel]').forEach((p) => p.classList.toggle('hide', p.dataset.panel !== b.dataset.tab));
  if (focus) b.focus();
};
tabBtns.forEach((b, i) => {
  b.addEventListener('click', () => select(b));
  b.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') select(tabBtns[(i + 1) % 3], true);
    if (e.key === 'ArrowLeft') select(tabBtns[(i + 2) % 3], true);
  });
});
// buang parameter kosong agar URL rapi
$$('[data-panel]').forEach((f) => f.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = new URLSearchParams();
  new FormData(f).forEach((v, k) => v && q.set(k, v));
  location.href = f.getAttribute('action') + (q.toString() ? '?' + q : '');
}));

// ---------- Daftar unggulan ----------
$('[data-featured-venues]').innerHTML = VENUES.slice(0, 8).map(venueCard).join('');
const picks = [['obsidian-club', 'V1'], ['helios-sky', 'C3'], ['velvet-room', 'V1'], ['lantern-rooftop-jkt', 'C2'], ['aurora-club-surabaya', 'S1'], ['obsidian-club', 'S2']];
$('[data-featured-tables]').innerHTML = picks.map(([c, t]) => { const club = CLUBS.find((x) => x.id === c); return tableCard(club, club.plan.tables.find((x) => x.id === t)); }).join('');

const evWrap = $('[data-featured-events]');
const chips = $('[data-ev-chips]');
chips.innerHTML = [['', 'Semua'], ...EVENT_CATS.map((c) => [c.id, c.label])].map(([id, l], i) => `<button class="chip" data-cat="${id}" aria-pressed="${i === 0}">${esc(l)}</button>`).join('');
const renderEv = (cat) => {
  const list = [...EVENTS].filter((e) => !cat || e.cat === cat).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  evWrap.innerHTML = list.map(eventCard).join('');
  observeReveal(evWrap);
};
chips.addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  $$('.chip', chips).forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
  renderEv(b.dataset.cat);
});
renderEv('');

const count = (city) => VENUES.filter((v) => v.city === city).length + CLUBS.filter((c) => c.city === city).length + EVENTS.filter((e) => e.city === city).length;
$('[data-destinations]').innerHTML = CITIES.map((c) => `<a class="dest reveal" href="${url('venue/?city=' + c.id)}"><img src="${img(c.img, 'sm')}" alt="" loading="lazy" width="640" height="480"><div class="in"><b>${esc(c.id)}</b><span>${count(c.id)} tempat &amp; acara · ${esc(c.tag)}</span></div></a>`).join('');

const ADV = [
  ['pov', 'POV 3D per posisi', 'Pandangan dihitung dari koordinat denah: jarak, sudut, dan apa yang terlihat.'],
  ['shield', 'Harga jujur', 'Min. spend, deposit, dan harga tiket all-in ditampilkan sebelum memesan.'],
  ['chat', 'Konfirmasi WhatsApp', 'Venue mengonfirmasi lewat kanal yang sudah dipakai tamu Indonesia.'],
  ['chart', 'Dasbor mitra', 'Kalender, denah, check-in, dan laporan untuk venue, klub, dan EO.'],
];
$('[data-adv]').innerHTML = ADV.map(([i, t, d]) => `<div class="adv reveal"><span class="ic">${ICON[i]}</span><h3>${t}</h3><p>${d}</p></div>`).join('');
observeReveal();

// ---------- Pratinjau POV di beranda (dimuat saat terlihat) ----------
const club = CLUBS.find((c) => c.id === 'obsidian-club');
const choices = ['S1', 'V1', 'R2', 'L4', 'B4'].map((id) => club.plan.tables.find((t) => t.id === id));
const pick = $('[data-pov-pick]');
pick.innerHTML = choices.map((t, i) => {
  const ins = tableInsight(club, t);
  return `<button data-t="${t.id}" aria-pressed="${i === 0}"><b>${esc(TABLE_CATS[t.cat].label)} · ${t.id}</b><span>${ins.dist.toFixed(1)} m ke DJ · ${ins.view.toLowerCase()} · s/d ${t.cap} orang</span></button>`;
}).join('');
const holder = $('[data-pov-home]');
whenVisible(holder, async () => {
  const pov = await mountPov(holder, { build: (s) => s.buildClub(club) });
  if (!pov) return;
  const show = (id, animate = true) => {
    const t = club.plan.tables.find((x) => x.id === id);
    pov.world.select(id);
    pov.go(pov.world.eyeFor(t), animate);
    const ins = tableInsight(club, t);
    pov.info(`<b>${t.id}</b> · ${esc(TABLE_CATS[t.cat].label)} · ${ins.dist.toFixed(1)} m ke DJ`);
  };
  setTimeout(() => show('S1'), 400);
  pick.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', pick).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    show(b.dataset.t);
  });
});
