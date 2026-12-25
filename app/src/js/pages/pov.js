import { $, $$, esc, url, params, setParams } from '../core/util.js';
import { observeReveal } from '../core/ui.js';
import { CLUBS, TABLE_CATS, tableInsight } from '../data/clubs.js';
import { SEATMAPS } from '../data/events.js';
import { mountPov } from '../components/pov.js';

const club = CLUBS.find((c) => c.id === 'obsidian-club');

const SCENES = {
  klub: {
    tab: 'Meja VIP klub', title: `Klub · ${club.name} (demo)`,
    desc: 'Booth VIP, meja panggung, sofa, dan high table di tepi dance floor. Bandingkan jarak ke DJ dan sudut pandangnya.',
    cta: ['Pilih meja di denah', `meja/detail.html?id=${club.id}`],
    build: (s) => s.buildClub(club),
    views: (w) => ['R2', 'V1', 'V4', 'L4', 'S1', 'B4'].map((id) => club.plan.tables.find((t) => t.id === id)).filter(Boolean).map((t) => {
      const ins = tableInsight(club, t);
      return { label: `${TABLE_CATS[t.cat].label} · ${t.id}`, sub: `${ins.dist.toFixed(1)} m ke DJ · s/d ${t.cap} orang`, sel: t.id, ...w.eyeFor(t) };
    }),
  },
  konser: {
    tab: 'Kursi konser', title: 'Konser arena (demo)',
    desc: 'Area festival berdiri, VIP duduk, tribun samping, dan tribun belakang dari peta kursi arena.',
    cta: ['Lihat acara konser', 'acara/?cat=konser'],
    build: (s) => s.buildConcert(SEATMAPS.arena),
    views: (w) => [
      { label: 'Festival · depan', sub: 'Berdiri, dekat barikade', ...w.eyeForGA(SEATMAPS.arena.sections[0]) },
      { label: 'VIP duduk · A1-A5', sub: 'Baris depan tengah', sel: 'A1-A5', ...w.eyeFor('A1-A5') },
      { label: 'Tribun samping · B2-C3', sub: 'Sudut miring ke panggung', sel: 'B2-C3', ...w.eyeFor('B2-C3') },
      { label: 'Tribun belakang · C2-F7', sub: 'Paling ekonomis', sel: 'C2-F7', ...w.eyeFor('C2-F7') },
    ],
  },
  stadion: {
    tab: 'Tribun stadion', title: 'Stadion sepak bola (demo)',
    desc: 'Tribun VIP, tribun seberang, dan ujung lapangan. Baris A selalu paling dekat lapangan.',
    cta: ['Lihat acara olahraga', 'acara/?cat=olahraga'],
    build: (s) => s.buildStadium(SEATMAPS.stadium),
    views: (w) => [
      ['TIM-A13', 'VIP tengah · baris A', 'Paling dekat lapangan'],
      ['TIM-E13', 'VIP tengah · baris E', 'Lebih tinggi, lebih luas'],
      ['BAR-E13', 'Tribun barat · baris E', 'Seberang tribun VIP'],
      ['UTA-A7', 'Tribun utara', 'Di belakang gawang'],
    ].map(([id, label, sub]) => ({ label, sub, sel: id, ...w.eyeFor(id) })).filter((v) => v.eye),
  },
  ballroom: {
    tab: 'Ballroom', title: 'Ballroom pernikahan (demo)',
    desc: 'Layout banquet: dari pintu masuk, meja VIP depan, tengah ruangan, sampai sudut paling jauh.',
    cta: ['Cari ballroom', 'venue/?type=ballroom'],
    build: (s) => s.buildBallroom({ layout: 'banquet' }),
    views: (w) => w.views.map((v) => ({ ...v })),
  },
};

const tabs = $('[data-scenes]');
const viewsEl = $('[data-views]');
const holder = $('[data-pov]');
tabs.innerHTML = Object.entries(SCENES).map(([k, s]) => `<button role="tab" data-s="${k}" aria-selected="false" style="color:#9fb0c6">${esc(s.tab)}</button>`).join('');

let pov = null;
let current = null;
let token = 0;

async function load(key) {
  if (key === current) return;
  current = key;
  const my = ++token;
  const sc = SCENES[key];
  $$('[data-s]', tabs).forEach((b) => { const on = b.dataset.s === key; b.setAttribute('aria-selected', String(on)); b.style.color = on ? '#fff' : '#9fb0c6'; b.style.borderColor = on ? 'var(--glow)' : 'transparent'; });
  $('[data-scene-title]').textContent = sc.title;
  $('[data-scene-desc]').textContent = sc.desc;
  const cta = $('[data-scene-cta]'); cta.textContent = sc.cta[0]; cta.href = url(sc.cta[1]);
  setParams({ scene: key });
  viewsEl.innerHTML = '';
  pov?.dispose();
  pov = null;
  const p = await mountPov(holder, { build: sc.build });
  if (my !== token) { p?.dispose(); return; }
  pov = p;
  if (!pov) return;
  const views = sc.views(pov.world);
  viewsEl.innerHTML = views.map((v, i) => `<button data-v="${i}" aria-pressed="false"><b>${esc(v.label)}</b><span>${esc(v.sub || '')}</span></button>`).join('');
  const go = (i) => {
    const v = views[i];
    pov.world.select?.(v.sel ?? null);
    pov.go(v);
    pov.info(`<b>${esc(v.label)}</b>`);
    $$('[data-v]', viewsEl).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === i)));
  };
  viewsEl.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) go(+b.dataset.v); };
  setTimeout(() => my === token && go(0), 350);
}

tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) load(b.dataset.s); });
tabs.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const keys = Object.keys(SCENES);
  const i = (keys.indexOf(current) + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length;
  load(keys[i]); $(`[data-s="${keys[i]}"]`, tabs).focus();
});

load(SCENES[params().scene] ? params().scene : 'klub');
observeReveal();
