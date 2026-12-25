import { $, $$, esc, img, url, params, setParams, rupiah, rupiahShort, todayISO, fmtDate, refCode, store } from '../core/util.js';
import { modal, toast, validate, formData, demoNote, lightbox, observeReveal, busy } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { ensureListing } from '../core/live-listing.js';
import { CLUBS, findClub, clubTypeLabel, TABLE_CATS, tableStatus, tableInsight, LIVE_TABLES } from '../data/clubs.js';
import { CONFIG } from '../config.js';
import { clubCard } from '../components/cards.js';
import { clubPlanSVG, drawCone, planLegend } from '../components/plans.js';
import { mountPov } from '../components/pov.js';
import { setFlow, swap } from '../components/flow.js';

if (CONFIG.live) await ensureListing('club', params().id);
const club = findClub(params().id) || CLUBS[0];
const P = params();
const TAX = 0.21; // perkiraan pajak + service (demo)
const DEPOSIT = 0.5;

document.title = `${club.name} — Reservasi meja & VIP di ${club.city} | VENOVIA`;
document.querySelector('meta[name="description"]').content = `Pesan meja di ${club.name}, ${club.area}. Pilih dari denah, lihat pandangan 3D ke DJ, min. spend mulai ${rupiahShort(club.minFrom)}.`;
$('[data-hero-img]').src = img(club.img);
$('[data-crumb]').textContent = club.name;
$('[data-name]').textContent = club.name;
$('[data-type]').textContent = clubTypeLabel(club.type);
$('[data-desc]').textContent = club.desc;
$('[data-meta]').innerHTML = [['pin', club.area], ['clock', `${club.days} · ${club.hours}`], ['bolt', club.music], ['user', `${club.age} · ${club.dress}`]]
  .map(([i, t]) => `<span class="row" style="gap:6px"><span style="width:18px;height:18px;display:inline-block">${ICON[i]}</span>${esc(t)}</span>`).join('');
$('[data-hours]').textContent = `${club.days}, ${club.hours}. Reservasi meja dihormati hingga 60 menit setelah jam datang yang dipilih.`;
$('[data-rules]').innerHTML = [`Usia ${club.age}, bawa KTP/paspor`, `Dress code: ${club.dress}`, 'Min. spend berlaku untuk F&B di meja', 'Deposit hangus bila tidak datang tanpa kabar', 'Venue berhak menolak tamu yang tidak sesuai aturan'].map((r) => `<li>${esc(r)}</li>`).join('');
$('[data-gal]').innerHTML = club.gallery.map((g, i) => `<button style="padding:0;border:0;border-radius:10px;overflow:hidden;aspect-ratio:1" data-i="${i}" aria-label="Buka foto ${i + 1}"><img src="${img(g, 'sm')}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover"></button>`).join('');
$('[data-gal]').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) lightbox(club.gallery.map((g) => ({ src: img(g), alt: `${club.name}${club.fromDb ? "" : " (foto ilustrasi)"}` })), +b.dataset.i); });
$('[data-related]').innerHTML = CLUBS.filter((c) => c.id !== club.id).slice(0, 4).map((c) => clubCard(c)).join('');
observeReveal();

// ---------- State ----------
const when = $('[data-when]');
const times = ['19.00', '20.00', '21.00', '22.00', '23.00', '00.00'];
when.elements.time.innerHTML = times.map((t) => `<option>${t}</option>`).join('');
when.elements.guests.innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} tamu</option>`).join('');
when.elements.date.min = todayISO();
when.elements.date.value = P.date || todayISO();
when.elements.time.value = club.type === 'club' ? '23.00' : '21.00';
when.elements.guests.value = P.guests && +P.guests <= 12 ? P.guests : '4';
let cat = '';
let selected = null;
let picked = !!P.table; // meja contoh yang dipilih otomatis untuk pratinjau 3D belum dihitung sebagai pilihan tamu
let pov = null;

const cats = $('[data-cats]');
cats.innerHTML = [['', 'Semua'], ...Object.entries(TABLE_CATS).filter(([k]) => club.plan.tables.some((t) => t.cat === k)).map(([k, v]) => [k, v.label])]
  .map(([k, l]) => `<button class="chip" type="button" data-cat="${k}" aria-pressed="${k === ''}">${esc(l)}</button>`).join('');
$('[data-legend]').innerHTML = planLegend();

const state = () => ({ date: when.elements.date.value || todayISO(), time: when.elements.time.value, guests: +when.elements.guests.value });

function renderPlan() {
  const { date, guests } = state();
  $('[data-plan]').innerHTML = clubPlanSVG(club, date);
  $$('.tbl', $('[data-plan]')).forEach((g) => {
    const t = club.plan.tables.find((x) => x.id === g.dataset.id);
    if ((cat && t.cat !== cat) || t.cap < guests) g.classList.add('dim');
    if (selected && t.id === selected.id) g.classList.add('sel');
  });
  if (selected && tableStatus(club.id, selected.id, date) === 'booked') { toast(`Meja ${selected.id} sudah dipesan di tanggal ini`); selected = null; renderInfo(); }
  drawCone($('.plan-svg'), selected, club.plan.stage);
  renderSummary();
}

function choose(id, scroll = false) {
  const t = club.plan.tables.find((x) => x.id === id);
  if (!t) return;
  const { date, guests } = state();
  const st = tableStatus(club.id, id, date);
  if (st === 'booked') { toast(`Meja ${id} sudah dipesan. Pilih meja lain.`); return; }
  if (t.cap < guests) toast(`Meja ${id} maksimal ${t.cap} orang. Kurangi jumlah tamu atau pilih meja lebih besar.`);
  selected = t;
  renderPlan();
  renderInfo();
  swap($('[data-tinfo]'));
  if (pov) { pov.world.select(id); pov.go(pov.world.eyeFor(t)); const ins = tableInsight(club, t); pov.info(`<b>${t.id}</b> · ${esc(TABLE_CATS[t.cat].label)} · ${ins.dist.toFixed(1)} m ke ${esc(club.plan.stage.label.toLowerCase())}`); }
  setParams({ id: club.id, table: id, date, guests });
  if (scroll && matchMedia('(max-width: 960px)').matches) $('[data-tinfo]').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderInfo() {
  const box = $('[data-tinfo]');
  if (!selected) { box.innerHTML = '<p class="muted">Pilih meja di denah untuk melihat detail dan pandangannya.</p>'; return; }
  const t = selected;
  const { date, guests } = state();
  const st = tableStatus(club.id, t.id, date);
  const ins = tableInsight(club, t);
  const fits = t.cap >= guests;
  box.innerHTML = `<div class="row" style="justify-content:space-between"><div><span class="eyebrow">${esc(TABLE_CATS[t.cat].label)}</span><h3 style="color:var(--text);font-size:1.4rem">Meja ${t.id}</h3></div>
      <span class="badge ${st === 'few' ? 'warn' : 'ok'}">${st === 'few' ? 'Hampir penuh' : 'Tersedia'}</span></div>
    <div class="kv"><div><b>${ins.dist.toFixed(1)} m</b><span>Ke ${esc(club.plan.stage.label.toLowerCase())}</span></div><div><b>s/d ${t.cap}</b><span>Orang</span></div><div><b>${rupiahShort(t.min)}</b><span>Min. spend</span></div></div>
    <div class="pros"><div><h4 class="g">Kelebihan</h4><ul>${ins.pros.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>Posisi seimbang</li>'}</ul></div><div><h4 class="y">Perlu diketahui</h4><ul>${ins.cons.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>Tidak ada catatan khusus</li>'}</ul></div></div>
    ${fits ? '' : `<div class="notice">Meja ini untuk maksimal ${t.cap} orang, kamu memilih ${guests} tamu.</div>`}
    <a class="btn btn-glow" href="#reservasi" ${fits ? '' : 'aria-disabled="true"'}>Lanjut reservasi meja ${t.id}</a>`;
}

function renderSummary() {
  const box = $('[data-summary]');
  const { date, time, guests } = state();
  const form = $('[data-res]');
  form.elements.table.value = selected?.id || '';
  setFlow(selected && picked ? 3 : 1);
  if (!selected) { box.innerHTML = '<b>Ringkasan</b><p class="muted small">Belum ada meja dipilih. Pilih meja di denah di atas.</p>'; renderSticky(); return; }
  const t = selected;
  const dep = t.min * DEPOSIT;
  box.innerHTML = `<div class="row" style="justify-content:space-between"><b>${esc(club.name)}</b><span class="badge vip">${esc(t.id)}</span></div>
    <div class="sum-row"><span>Meja</span><b>${esc(TABLE_CATS[t.cat].label)} · ${t.id}</b></div>
    <div class="sum-row"><span>Tanggal</span><b>${fmtDate(date)}</b></div>
    <div class="sum-row"><span>Jam datang</span><b>${time}</b></div>
    <div class="sum-row"><span>Tamu</span><b>${guests} orang${t.cap < guests ? ' ⚠' : ''}</b></div>
    <div class="sum-row"><span>Min. spend F&amp;B</span><b>${rupiah(t.min)}</b></div>
    <div class="sum-row"><span class="muted">Perkiraan pajak &amp; service (${Math.round(TAX * 100)}%)</span><span>${rupiah(t.min * TAX)}</span></div>
    <div class="sum-row total"><span>Perkiraan total minimal</span><span>${rupiah(t.min * (1 + TAX))}</span></div>
    <div class="sum-row"><span>Deposit setelah konfirmasi</span><b>${rupiah(dep)}</b></div>
    <p class="xs muted">≈ ${rupiahShort((t.min * (1 + TAX)) / guests)} per orang.</p>
    <details class="explain"><summary>Apa itu min. spend &amp; deposit?</summary><p class="small muted"><b>Min. spend</b>: belanja makanan &amp; minuman minimal di meja selama malam itu, bukan biaya tambahan. <b>Deposit</b>: ${Math.round(DEPOSIT * 100)}% dari min. spend, dibayar setelah venue konfirmasi, lalu dipotong dari tagihan.</p></details>`;
  renderSticky();
}

function renderSticky() {
  const bar = $('[data-sticky]');
  if (!bar) return;
  const txt = $('[data-sticky-text]', bar);
  const btn = $('[data-sticky-btn]', bar);
  if (!selected) { txt.innerHTML = '<b>Belum pilih meja</b><span>Ketuk meja di denah</span>'; btn.textContent = 'Pilih meja'; btn.setAttribute('href', '#plan-title'); return; }
  const { guests } = state();
  txt.innerHTML = `<b>Meja ${esc(selected.id)} · ${esc(TABLE_CATS[selected.cat].label)}</b><span>Min. spend ${rupiahShort(selected.min)} · ${guests} tamu</span>`;
  btn.textContent = 'Reservasi';
  btn.setAttribute('href', '#reservasi');
}

$('[data-plan]').addEventListener('click', (e) => { const g = e.target.closest('.tbl'); if (g) { picked = true; choose(g.dataset.id, true); } });
$('[data-plan]').addEventListener('keydown', (e) => { const g = e.target.closest('.tbl'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); picked = true; choose(g.dataset.id); } });
cats.addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; $$('.chip', cats).forEach((c) => c.setAttribute('aria-pressed', String(c === b))); renderPlan(); });
when.addEventListener('change', () => { renderPlan(); renderInfo(); });

// ---------- Reservasi ----------
$('[data-res]').addEventListener('submit', (e) => {
  e.preventDefault();
  if (CONFIG.live) { liveReserve(e.currentTarget); return; }
  const form = e.currentTarget;
  if (!selected) { toast('Pilih meja di denah terlebih dahulu'); $('[data-plan]').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const { date, time, guests } = state();
  if (selected.cap < guests) { toast(`Meja ${selected.id} maksimal ${selected.cap} orang`); return; }
  if (!validate(form)) return;
  const d = formData(form);
  const code = refCode('VTB');
  const t = selected;
  store.addActivity({ type: 'meja', code, title: `${club.name} · Meja ${t.id}`, detail: `${fmtDate(date)} ${time} · ${guests} tamu · min. spend ${rupiahShort(t.min)}`, link: `meja/detail.html?id=${club.id}&table=${t.id}&date=${date}`, status: 'Demo — belum dikirim' });
  modal(`<div class="success-ic">${ICON.check}</div>
    <h2 style="font-size:1.5rem">Permintaan reservasi dibuat (demo)</h2>
    <p class="muted">Pada versi live, <b>${esc(club.name)}</b> menerima permintaan ini dan mengonfirmasi lewat WhatsApp ke ${esc(d.whatsapp)}. Setelah dikonfirmasi, kamu membayar deposit ${rupiah(t.min * DEPOSIT)}.</p>
    <div><span class="xs muted">Kode referensi</span><br><span class="ref-code">${code}</span></div>
    <div class="card-panel stack" style="gap:6px;padding:16px">
      <div class="sum-row"><span>Meja</span><b>${esc(TABLE_CATS[t.cat].label)} · ${t.id}</b></div>
      <div class="sum-row"><span>Waktu</span><b>${fmtDate(date)} · ${time}</b></div>
      <div class="sum-row"><span>Tamu</span><b>${guests} orang</b></div>
      <div class="sum-row"><span>Min. spend</span><b>${rupiah(t.min)}</b></div>
    </div>
    <ol class="small muted" style="margin:0;padding-left:18px"><li>Venue mengonfirmasi ketersediaan (live: maks. 2 jam).</li><li>Bayar deposit lewat tautan resmi.</li><li>Tunjukkan kode booking di pintu masuk.</li></ol>
    ${demoNote('Reservasi ini')}
    <div class="row"><a class="btn btn-primary" href="${url('saya/')}">Lihat aktivitas saya</a><button class="btn btn-ghost" data-close>Tutup</button></div>`);
  form.reset();
});

// ---------- Mode live: status meja & reservasi dari database ----------
let liveData = null;
async function loadLive() {
  const { date } = state();
  const { be } = await import('../core/live-booking.js');
  try {
    liveData = await be.rpc('club_live', { p_slug: club.id, p_date: date });
  } catch (err) { toast(err.friendly || 'Gagal memuat ketersediaan meja'); return; }
  if (!liveData) return;
  const map = {};
  for (const t of liveData.tables) map[t.code] = liveData.session?.open && t.status === 'available' ? 'open' : 'booked';
  LIVE_TABLES.set(`${club.id}|${date}`, map);
  // Harga dari database (bisa berbeda per malam, mis. malam tahun baru)
  for (const t of liveData.tables) { const x = club.plan.tables.find((y) => y.id === t.code); if (x) x.min = Number(t.min_spend); }
  const note = $('[data-live-note]');
  if (note) note.textContent = liveData.session?.open ? '' : 'Malam ini belum dibuka untuk reservasi. Pilih tanggal lain.';
  renderPlan(); renderInfo();
}
if (CONFIG.live) {
  when.addEventListener('change', loadLive);
  $('[data-plan]').insertAdjacentHTML('beforebegin', '<p class="small" data-live-note style="color:var(--warn)"></p>');
  const agree = $('[data-res] [name=agree]')?.nextElementSibling;
  if (agree) agree.innerHTML = 'Saya memahami ketentuan min. spend &amp; deposit. Meja ditahan sementara sampai deposit dibayar.<span class="err" style="display:block"></span>';
  const btn = $('[data-res] button[type=submit]');
  if (btn) btn.textContent = 'Tahan meja & lanjut bayar deposit';
  // tamu login: isi nama & email dari akun
  import('../core/live-booking.js').then(async ({ be }) => {
    const u = await be.getUser(); if (!u) return;
    const f = $('[data-res]');
    if (!f.elements.email.value) f.elements.email.value = u.email;
    const p = await be.getProfile().catch(() => null);
    if (p?.full_name && !f.elements.name.value) f.elements.name.value = p.full_name;
  });
  loadLive();
}

async function liveReserve(form) {
  if (!selected) { toast('Pilih meja di denah terlebih dahulu'); $('[data-plan]').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const { date, time, guests } = state();
  if (selected.cap < guests) { toast(`Meja ${selected.id} maksimal ${selected.cap} orang`); return; }
  if (!validate(form)) return;
  const lb = await import('../core/live-booking.js');
  await lb.ensureLogin();
  const t = liveData?.tables.find((x) => x.code === selected.id);
  if (!liveData?.session?.open || !t) { toast('Malam ini belum dibuka untuk reservasi. Pilih tanggal lain.'); return; }
  const d = formData(form);
  const scope = `table:${t.id}:${liveData.session.id}`;
  const btn = $('button[type=submit]', form); busy(btn, true);
  try {
    const r = await lb.be.rpc('hold_table', {
      p_session_id: liveData.session.id, p_table_id: t.id, p_guest_count: guests, p_idempotency_key: lb.idemKey(scope),
      p_contact_name: d.name.trim(), p_contact_phone: lb.normPhone(d.whatsapp),
      p_notes: [`Jam datang ${time}`, d.occasion, d.note].filter(Boolean).join(' · ').slice(0, 1000),
    });
    lb.clearIdem(scope);
    location.assign(lb.orderUrl(r.booking_id));
  } catch (err) {
    toast(lb.bookingError(err));
    if (/TABLE_UNAVAILABLE/.test(err.message)) { lb.clearIdem(scope); selected = null; loadLive(); }
    busy(btn, false);
  }
}

// ---------- Init ----------
renderPlan();
if (P.table) { selected = club.plan.tables.find((t) => t.id === P.table) || null; renderPlan(); renderInfo(); }
const firstOpen = () => club.plan.tables.find((t) => t.cat === 'vip' && tableStatus(club.id, t.id, state().date) !== 'booked') || club.plan.tables[0];

const povHolder = $('[data-pov]');
const loadPov = () => mountPov(povHolder, { build: (s) => s.buildClub(club) }).then((p) => {
  pov = p;
  if (!pov) return;
  setTimeout(() => choose((selected || firstOpen()).id), 500);
});
if (matchMedia('(max-width: 640px)').matches) {
  povHolder.innerHTML = `<button class="pov-poster pov-poster-sm" type="button"><span class="ic">${ICON.pov}</span><b>Lihat pandangan dari meja ini</b><span>Pratinjau 3D · ±140 KB</span></button>`;
  povHolder.querySelector('button').addEventListener('click', () => { povHolder.innerHTML = ''; loadPov(); }, { once: true });
} else loadPov();
