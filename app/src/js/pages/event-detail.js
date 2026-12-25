import { $, $$, esc, img, url, params, rupiah, rupiahShort, fmtDate, session } from '../core/util.js';
import { toast, observeReveal, busy } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { EVENTS, SEATMAPS, CAT_COLORS, findEvent, eventCatLabel, seatSold, LIVE_TAKEN } from '../data/events.js';
import { CONFIG } from '../config.js';
import { ensureListing } from '../core/live-listing.js';
import { findClub } from '../data/clubs.js';
import { seatsFor } from '../data/seat-geometry.js';
import { seatMapSVG } from '../components/plans.js';
import { eventCard } from '../components/cards.js';
import { mountPov, whenVisible } from '../components/pov.js';
import { setFlow } from '../components/flow.js';

if (CONFIG.live) await ensureListing('event', params().id);
const ev = findEvent(params().id) || EVENTS[0];
const MAX = CONFIG.live ? 10 : 8;
// Demo: contoh biaya layanan. Live: harga tiket = harga akhir (komisi VENOVIA dipotong dari bagian penyelenggara).
const FEE = CONFIG.live ? 0 : 10000;

// ---------- Info dasar ----------
document.title = `${ev.title} — Tiket di ${ev.venue}, ${ev.city} | VENOVIA`;
document.querySelector('meta[name="description"]').content = `${ev.title}, ${fmtDate(ev.date)} ${ev.time} di ${ev.venue}, ${ev.city}. Pilih kategori tiket${ev.seatmap ? ', pilih kursi, dan lihat pandangan dari kursimu' : ''}.`;
$('[data-hero-img]').src = img(ev.img);
$('[data-crumb]').textContent = ev.title;
$('[data-cat]').textContent = eventCatLabel(ev.cat);
$('[data-title]').textContent = ev.title;
$('[data-artist]').textContent = ev.artist;
$('[data-meta]').innerHTML = [['calendar', fmtDate(ev.date)], ['clock', `${ev.time} WIB`], ['pin', `${ev.venue}, ${ev.city}`]]
  .map(([i, t]) => `<span class="row" style="gap:6px"><span style="width:18px;height:18px;display:inline-block">${ICON[i]}</span>${esc(t)}</span>`).join('');
$('[data-desc]').textContent = ev.desc;
$('[data-facts]').innerHTML = [['Tanggal', fmtDate(ev.date, false)], ['Pintu dibuka', openTime(ev.time)], ['Jenis tiket', ev.seatmap ? 'Kursi bernomor + area' : 'Berdiri / bebas'], ['Batas pesanan', `${MAX} tiket`]]
  .map(([k, v]) => `<div class="card-panel" style="padding:14px 16px"><span class="xs muted">${k}</span><br><b>${esc(v)}</b></div>`).join('');
$('[data-loc]').textContent = ev.fromDb ? `${ev.venue}, ${ev.city}.` : `${ev.venue}, ${ev.city}. Venue dan alamat pada versi demo bersifat ilustrasi.`;
$('[data-maps]').href = `https://www.google.com/maps/search/${encodeURIComponent(ev.city)}`;
$('[data-org]').textContent = `${ev.organizer}. Penyelenggara bertanggung jawab atas pelaksanaan acara; VENOVIA menyediakan pemesanan (versi live).`;
$('[data-related]').innerHTML = EVENTS.filter((e) => e.id !== ev.id && (e.cat === ev.cat || e.city === ev.city)).slice(0, 4).map(eventCard).join('');
observeReveal();

function openTime(t) { const [h, m] = t.split('.').map(Number); return `${String((h + 23) % 24).padStart(2, '0')}.${String(m).padStart(2, '0')}`; }

// ---------- Kursi & kategori ----------
const map = ev.seatmap ? SEATMAPS[ev.seatmap] : null;
const scale = ev.seatmap === 'stadium' ? (ev.id === 'hoops-final' ? 0.75 : 1.5) : ev.seatmap === 'theater' ? 0.42 : 0.55;
const seats = map ? seatsFor(map) : [];
const seatById = Object.fromEntries(seats.map((s) => [s.id, s]));
const seatedCats = new Set(seats.map((s) => s.cat));
const gaSecByCat = map ? Object.fromEntries(map.sections.filter((s) => s.ga).map((s) => [s.cat, s])) : {};
const qty = Object.fromEntries(Object.keys(ev.tickets).map((k) => [k, 0]));
const chosen = new Set(); // id kursi terpilih

const distToStage = (s) => {
  const st = map.stage;
  const dx = Math.max(Math.abs(s.x - st.x) - st.w / 2, 0), dy = Math.max(Math.abs(s.y - st.y) - st.h / 2, 0);
  return Math.hypot(dx, dy) * scale;
};
const total = () => Object.values(qty).reduce((a, b) => a + b, 0);

$('[data-tip]').textContent = map
  ? 'Atur jumlah tiket. Untuk kategori berkursi, kami pilihkan kursi terbaik yang tersedia; kamu bisa menggantinya langsung di peta kursi di bawah.'
  : 'Acara ini tanpa kursi bernomor. Atur jumlah tiket per kategori.';

$('[data-tickets]').innerHTML = Object.entries(ev.tickets).map(([k, [label, price]]) => `
  <div class="tcat" data-k="${k}">
    <span class="sw" style="background:${CAT_COLORS[k] || '#168bff'}"></span>
    <div><b>${esc(label)}</b><div class="xs muted">${seatedCats.has(k) ? 'Kursi bernomor · bisa dipilih di peta' : gaSecByCat[k] ? 'Area berdiri · lihat posisi di peta' : 'Tanpa nomor kursi'}</div></div>
    <div class="tprice"><b>${rupiah(price)}</b></div>
    <div class="stepper"><button type="button" data-minus aria-label="Kurangi ${esc(label)}">−</button><output aria-live="polite">0</output><button type="button" data-plus aria-label="Tambah ${esc(label)}">+</button></div>
  </div>`).join('');

function bestSeat(cat) {
  return seats.filter((s) => s.cat === cat && !chosen.has(s.id) && !seatSold(ev.id, s.id))
    .sort((a, b) => distToStage(a) - distToStage(b) || Math.abs(a.x - map.stage.x) - Math.abs(b.x - map.stage.x))[0];
}

function add(cat, seatId) {
  if (total() >= MAX) { toast(`Maksimal ${MAX} tiket per pesanan`); return false; }
  if (seatedCats.has(cat)) {
    const s = seatId ? seatById[seatId] : bestSeat(cat);
    if (!s) { toast('Kursi di kategori ini habis'); return false; }
    chosen.add(s.id);
    focusSeat(s.id);
  } else if (gaSecByCat[cat]) focusGA(gaSecByCat[cat]);
  qty[cat]++;
  update();
  return true;
}
function remove(cat, seatId) {
  if (!qty[cat]) return;
  if (seatedCats.has(cat)) {
    const id = seatId || [...chosen].reverse().find((x) => seatById[x].cat === cat);
    chosen.delete(id);
  }
  qty[cat]--;
  update();
}

$('[data-tickets]').addEventListener('click', (e) => {
  const row = e.target.closest('.tcat'); if (!row) return;
  if (e.target.closest('[data-plus]')) add(row.dataset.k);
  if (e.target.closest('[data-minus]')) remove(row.dataset.k);
});

function update() {
  $$('.tcat').forEach((row) => {
    const k = row.dataset.k;
    row.classList.toggle('on', qty[k] > 0);
    $('output', row).textContent = qty[k];
    $('[data-minus]', row).disabled = !qty[k];
    $('[data-plus]', row).disabled = total() >= MAX;
  });
  $$('.seat', $('[data-map]')).forEach((c) => c.classList.toggle('sel', chosen.has(c.dataset.id)));
  renderSummary();
}

function renderSummary() {
  const n = total();
  setFlow(n ? 3 : 0);
  const lines = Object.entries(qty).filter(([, q]) => q).map(([k, q]) => {
    const [label, price] = ev.tickets[k];
    const ids = [...chosen].filter((x) => seatById[x].cat === k);
    return `<div class="sum-row"><span>${q}× ${esc(label)}${ids.length ? `<br><span class="xs muted">${ids.map(esc).join(', ')}</span>` : ''}</span><b>${rupiah(price * q)}</b></div>`;
  }).join('');
  const sub = Object.entries(qty).reduce((a, [k, q]) => a + ev.tickets[k][1] * q, 0);
  $('[data-summary]').innerHTML = `<div class="price-line"><span class="muted small">Mulai</span><b>${rupiahShort(Math.min(...Object.values(ev.tickets).map((t) => t[1])))}</b></div>
    <div class="small"><b>${esc(ev.title)}</b><br><span class="muted">${fmtDate(ev.date)} · ${esc(ev.time)} · ${esc(ev.venue)}</span></div>
    ${n ? `${lines}
      ${FEE ? `<div class="sum-row"><span class="muted">Biaya layanan (contoh, ${rupiah(FEE)}/tiket)</span><span>${rupiah(FEE * n)}</span></div>` : ''}
      <div class="sum-row total"><span>Total (semua sudah termasuk)</span><span>${rupiah(sub + FEE * n)}</span></div>
      <button class="btn btn-primary btn-block" data-checkout>Lanjut ke checkout</button>`
    : '<p class="muted small">Belum ada tiket dipilih. Tambah jumlah tiket di kategori sebelah kiri.</p>'}
    <p class="xs muted">${CONFIG.live ? 'Harga yang tampil adalah harga akhir. Tiket ditahan sementara untukmu saat lanjut ke pembayaran.' : 'Harga yang tampil adalah harga akhir. Versi demo: tidak ada pembayaran atau tiket sah yang dibuat.'}</p>`;
  const bar = $('[data-sticky]');
  if (bar) {
    $('[data-sticky-text]', bar).innerHTML = n ? `<b>${n} tiket · ${rupiah(sub + FEE * n)}</b><span>Sudah termasuk biaya layanan</span>` : '<b>Belum ada tiket</b><span>Pilih kategori tiket</span>';
    const btn = $('[data-sticky-btn]', bar);
    btn.textContent = n ? 'Checkout' : 'Pilih tiket';
    btn.setAttribute('href', n ? '#' : '#tiket');
    btn.onclick = n ? (e) => { e.preventDefault(); $('[data-checkout]')?.click(); } : null;
  }
  $('[data-checkout]')?.addEventListener('click', (e) => {
    if (CONFIG.live) { liveCheckout(e.currentTarget); return; }
    const order = {
      eventId: ev.id, createdAt: Date.now(), expires: Date.now() + 10 * 60 * 1000, fee: FEE,
      items: Object.entries(qty).filter(([, q]) => q).map(([k, q]) => ({ cat: k, label: ev.tickets[k][0], price: ev.tickets[k][1], qty: q, seats: [...chosen].filter((x) => seatById[x].cat === k) })),
    };
    const json = JSON.stringify(order);
    const saved = session.set('venovia.order', json);
    location.href = url(`acara/checkout.html?id=${ev.id}${saved ? '' : '&o=' + encodeURIComponent(json)}`);
  });
}

// ---------- Peta kursi + POV ----------
let pov = null;
const info = $('[data-seat-info]');

function focusSeat(id) {
  const s = seatById[id];
  const [label, price] = ev.tickets[s.cat];
  const d = distToStage(s);
  const sec = map.sections.find((x) => x.id === s.sec);
  info.innerHTML = `<div class="row" style="justify-content:space-between"><div><span class="eyebrow">${esc(label)}</span><h3 style="color:var(--text);font-size:1.3rem">Kursi ${esc(id)}</h3></div><span class="badge ${chosen.has(id) ? 'ok' : 'light'}">${chosen.has(id) ? 'Dipilih' : 'Tersedia'}</span></div>
    <div class="kv"><div><b>${d.toFixed(0)} m</b><span>Ke ${esc(map.stage.label.toLowerCase())}</span></div><div><b>${esc(sec.label || sec.id)}</b><span>Section · baris ${esc(s.row)}</span></div><div><b>${rupiahShort(price)}</b><span>Per tiket</span></div></div>
    <p class="xs" style="color:var(--muted-dark)">Pandangan 3D dihitung dari koordinat kursi ini. Ilustrasi, bukan foto venue.</p>`;
  if (pov) { pov.world.select(id); pov.go(pov.world.eyeFor(id)); pov.info(`<b>${esc(id)}</b> · ${d.toFixed(0)} m ke ${esc(map.stage.label.toLowerCase())}`); }
}
function focusGA(sec) {
  const [label, price] = ev.tickets[sec.cat];
  info.innerHTML = `<div><span class="eyebrow">${esc(label)}</span><h3 style="color:var(--text);font-size:1.3rem">${esc(sec.label)}</h3></div>
    <div class="kv"><div><b>Berdiri</b><span>Tanpa nomor</span></div><div><b>Bebas</b><span>Posisi siapa cepat</span></div><div><b>${rupiahShort(price)}</b><span>Per tiket</span></div></div>
    <p class="xs" style="color:var(--muted-dark)">Pandangan dari sekitar tengah area. Posisi nyata tergantung waktu kedatanganmu.</p>`;
  if (pov) { pov.world.select(null); pov.go(pov.world.eyeForGA(sec)); pov.info(`<b>${esc(sec.label)}</b>`); }
}

if (map) {
  $('[data-map]').innerHTML = seatMapSVG(ev, map);
  $('[data-map-legend]').innerHTML = Object.entries(ev.tickets).map(([k, [l]]) => `<span><i style="background:${CAT_COLORS[k]}"></i>${esc(l)}</span>`).join('') +
    '<span><i style="background:#d5e1ec"></i>Terjual</span><span><i style="background:var(--c-red)"></i>Pilihanmu</span>';
  $('[data-map]').addEventListener('click', (e) => {
    const seat = e.target.closest('.seat');
    if (seat) {
      const id = seat.dataset.id;
      if (seat.classList.contains('sold')) { toast(`Kursi ${id} sudah terjual`); return; }
      if (chosen.has(id)) { remove(seatById[id].cat, id); focusSeat(id); return; }
      if (!add(seatById[id].cat, id)) focusSeat(id);
      return;
    }
    const ga = e.target.closest('.ga');
    if (ga) { const sec = gaSecByCat[ga.dataset.cat]; if (!qty[sec.cat]) add(sec.cat); else focusGA(sec); }
  });
  $('[data-map]').addEventListener('keydown', (e) => { const ga = e.target.closest('.ga'); if (ga && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ga.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
} else {
  $('[data-map-wrap]').innerHTML = ev.clubId
    ? `<div class="stack"><h3 style="color:var(--text)">Tiket masuk tanpa kursi</h3><p class="small" style="color:var(--muted-dark)">Ingin meja atau sofa? Pesan lewat denah ${esc(findClub(ev.clubId).name)}, lengkap dengan pandangan 3D dari meja.</p><a class="btn btn-glow" href="${url(`meja/detail.html?id=${ev.clubId}&date=${ev.date}`)}">Pilih meja di denah</a></div>`
    : `<div class="stack"><h3 style="color:var(--text)">Area berdiri (general admission)</h3><p class="small" style="color:var(--muted-dark)">Acara ini tanpa kursi bernomor. Pratinjau di samping adalah ilustrasi panggung standar dari area depan, bukan layout ${esc(ev.venue)} yang sebenarnya.</p></div>`;
  // judul peta ikut terganti oleh blok di atas
}

const loadPov = async () => {
  pov = await mountPov($('[data-pov]'), {
    label: map ? 'Ilustrasi 3D dari peta kursi · bukan foto venue' : 'Ilustrasi 3D umum · bukan layout venue ini',
    build: (s) => {
      if (map && ev.seatmap === 'stadium') return s.buildStadium(map, { court: ev.id === 'hoops-final' });
      if (map) return s.buildConcert(map, { theater: ev.seatmap === 'theater' });
      if (ev.clubId) return s.buildClub(findClub(ev.clubId));
      return s.buildConcert(SEATMAPS.arena);
    },
  });
  if (!pov) return;
  setTimeout(() => {
    if (chosen.size) return focusSeat([...chosen].at(-1));
    if (map) { const vip = bestSeat(Object.keys(ev.tickets).find((k) => seatedCats.has(k) && k === 'vip') || [...seatedCats][0]); if (vip) focusSeat(vip.id); }
    else if (!ev.clubId) pov.go(pov.world.eyeForGA(SEATMAPS.arena.sections[0]));
  }, 400);
};
const povHolder = $('[data-pov]');
if (matchMedia('(max-width: 640px)').matches) {
  povHolder.innerHTML = `<button class="pov-poster pov-poster-sm" type="button"><span class="ic">${ICON.pov}</span><b>Lihat pandangan dari kursi</b><span>Pratinjau 3D · ±140 KB</span></button>`;
  povHolder.querySelector('button').addEventListener('click', () => { povHolder.innerHTML = ''; loadPov(); }, { once: true });
} else whenVisible(povHolder, loadPov);

// ---------- Mode live: stok & kursi dari database, tahan tiket di server ----------
let liveEv = null;
async function loadLive() {
  const { be } = await import('../core/live-booking.js');
  try { liveEv = await be.rpc('event_live', { p_slug: ev.id }); } catch (err) { toast(err.friendly || 'Gagal memuat ketersediaan tiket'); return; }
  if (!liveEv) return;
  const taken = new Set(liveEv.taken);
  LIVE_TAKEN.set(ev.id, taken);
  for (const id of [...chosen]) if (taken.has(id)) { chosen.delete(id); qty[seatById[id].cat]--; toast(`Kursi ${id} baru saja diambil orang lain`); }
  if (map) { $('[data-map]').innerHTML = seatMapSVG(ev, map); }
  // stok per kategori (dicocokkan lewat nama)
  for (const [k, [label]] of Object.entries(ev.tickets)) {
    const c = liveEv.categories.find((x) => x.name === label);
    const row = $(`.tcat[data-k="${k}"]`);
    if (!row) continue;
    const left = c ? Number(c.remaining) : 0;
    row.dataset.left = left;
    const note = row.querySelector('.xs');
    if (note && (left <= 20 || !c)) note.textContent = left ? `Sisa ${left} tiket` : 'Habis';
  }
  if (!liveEv.on_sale) toast('Penjualan tiket acara ini belum dibuka atau sudah ditutup');
  update();
}
async function liveCheckout(btn) {
  for (const [k, q] of Object.entries(qty)) {
    const row = $(`.tcat[data-k="${k}"]`);
    if (q && row?.dataset.left !== undefined && q > +row.dataset.left) { toast(`Sisa tiket ${ev.tickets[k][0]} tidak cukup`); return; }
  }
  const lb = await import('../core/live-booking.js');
  const user = await lb.be.getUser();
  if (!user) {
    sessionStorage.setItem('venovia.evsel.' + ev.id, JSON.stringify({ qty, seats: [...chosen] }));
    return lb.ensureLogin();
  }
  const items = Object.entries(qty).filter(([k, q]) => q && !seatedCats.has(k)).map(([k, q]) => ({ name: ev.tickets[k][0], quantity: q }));
  const seatLabels = [...chosen];
  const scope = `event:${ev.id}:${JSON.stringify(items)}:${seatLabels.sort().join(',')}`;
  busy(btn, true);
  try {
    const p = await lb.be.getProfile().catch(() => null);
    const r = await lb.be.rpc('hold_tickets_by_label', {
      p_slug: ev.id, p_items: items, p_seat_labels: seatLabels, p_idempotency_key: lb.idemKey(scope),
      p_contact_name: p?.full_name || null, p_contact_phone: p?.phone || null,
    });
    lb.clearIdem(scope);
    sessionStorage.removeItem('venovia.evsel.' + ev.id);
    location.assign(lb.orderUrl(r.booking_id));
  } catch (err) {
    toast(lb.bookingError(err));
    if (/SEAT_UNAVAILABLE|SOLD_OUT/.test(err.message)) { lb.clearIdem(scope); loadLive(); }
    busy(btn, false);
  }
}
if (CONFIG.live) {
  // kembalikan pilihan setelah login
  try {
    const saved = JSON.parse(sessionStorage.getItem('venovia.evsel.' + ev.id) || 'null');
    if (saved) { Object.assign(qty, saved.qty); saved.seats.forEach((id) => seatById[id] && chosen.add(id)); }
  } catch { /* abaikan */ }
  loadLive();
}

update();
