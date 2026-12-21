import { $, $$, esc, img, url, params, rupiah, rupiahShort, num, todayISO, refCode, store, fmtDate } from '../core/util.js';
import { lightbox, modal, toast, validate, formData, demoNote, observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { VENUES, findVenue, venueTypeLabel, EVENT_KINDS } from '../data/venues.js';
import { CLUBS } from '../data/clubs.js';
import { SEATMAPS } from '../data/events.js';
import { venueCard } from '../components/cards.js';
import { mountPov, whenVisible } from '../components/pov.js';
import { CONFIG } from '../config.js';
import { ensureListing } from '../core/live-listing.js';

if (CONFIG.live) await ensureListing('venue', params().id);

const v = findVenue(params().id) || VENUES[0];
document.title = `${v.name} — Sewa venue di ${v.city} | VENOVIA`;
document.querySelector('meta[name="description"]').content = `${v.name}, ${venueTypeLabel(v.type)} di ${v.area}. Kapasitas hingga ${num(v.standing)} tamu, mulai ${rupiahShort(v.priceFrom)} ${v.priceUnit}. Lihat tur 3D dan ajukan penawaran.`;

$('[data-crumb]').textContent = v.name;
$('[data-name]').textContent = v.name;
$('[data-sub]').innerHTML = [venueTypeLabel(v.type), v.area, `${num(v.seated)} duduk · ${num(v.standing)} berdiri`, `Membalas ${v.response}`].map((s) => `<span>${esc(s)}</span>`).join('<span>·</span>');

// Galeri
const pics = v.gallery.map((g, i) => ({ src: img(g), alt: `${v.name}, foto ${i + 1}${v.fromDb ? '' : ' (ilustrasi)'}` }));
$('[data-gallery]').innerHTML = v.gallery.slice(0, 5).map((g, i) => `<button data-i="${i}" aria-label="Buka foto ${i + 1}"><img src="${img(g, i ? 'sm' : '')}" alt="${esc(pics[i].alt)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} width="1280" height="853"></button>`).join('') +
  `<button class="btn btn-white btn-sm all" data-i="0">${ICON.grid} Lihat ${pics.length} foto</button>`;
$('[data-gallery]').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) lightbox(pics, +b.dataset.i); });

// Fakta
$('[data-facts]').innerHTML = [[num(v.seated), 'Tamu duduk'], [num(v.standing), 'Tamu berdiri'], [num(v.sizeM2) + ' m²', 'Luas'], [v.response, 'Waktu respons']].map(([b, s]) => `<div class="fact"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
$('[data-desc]').textContent = v.desc;
$('[data-kinds]').innerHTML = v.kinds.map((k) => `<span class="chip" style="pointer-events:none">${esc(k)}</span>`).join('');
$('[data-facilities]').innerHTML = v.facilities.map((f) => `<li>${esc(f)}</li>`).join('');
$('[data-layouts]').innerHTML = v.layouts.map(([l, c]) => `<div class="card-panel row" style="justify-content:space-between;padding:16px 18px"><span>${esc(l)}</span><b>${num(c)} ${l.startsWith('Pameran') ? 'booth' : 'tamu'}</b></div>`).join('');
$('[data-packages]').innerHTML = v.packages.map(([l, p]) => `<div class="card-panel row" style="justify-content:space-between;padding:16px 18px"><span>${esc(l)}</span><b>${rupiah(p)}</b></div>`).join('');
$('[data-area]').textContent = `${v.area}`;
$('[data-map]').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.area)}`;
$('[data-price]').textContent = rupiahShort(v.priceFrom);
$('[data-unit]').textContent = v.priceUnit;
$('[data-resp]').textContent = v.response.replace('<', 'dalam kurang dari');

// Ketersediaan: kalender 2 bulan. Mode demo = pola contoh yang tetap per venue (bukan data venue sungguhan).
function renderAvailability() {
  const box = $('[data-avail]');
  if (CONFIG.live) {
    $('[data-avail-badge]').hidden = true;
    $('[data-avail-note]').textContent = `Ketersediaan tanggal dikonfirmasi langsung oleh venue di penawaran. Pilih tanggal di formulir; venue membalas ${v.response.replace('<', 'dalam kurang dari')}.`;
    box.hidden = true;
    return;
  }
  let seed = [...v.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) % 1000) / 1000;
  const status = {};
  const today = todayISO();
  for (let i = 1; i < 70; i++) {
    const r = rnd(), d = todayISO(i), wd = new Date(d + 'T00:00:00').getDay();
    status[d] = r < (wd === 6 || wd === 0 ? 0.45 : 0.18) ? 'booked' : r > 0.92 ? 'held' : 'free';
  }
  const WK = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const MON = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const month = (offset) => {
    const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + offset);
    const y = base.getFullYear(), m = base.getMonth();
    const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
    let cells = WK.map((w) => `<span class="wk">${w}</span>`).join('') + '<span></span>'.repeat(first);
    for (let d = 1; d <= days; d++) {
      const k = iso(y, m, d), st = k <= today ? 'past' : status[k] || 'free';
      const lbl = `${d} ${MON[m]}: ${st === 'booked' ? 'sudah dipesan' : st === 'held' ? 'sedang ditahan' : st === 'past' ? 'sudah lewat' : 'tersedia'}`;
      cells += `<button type="button" data-d="${k}" class="${st}" aria-label="${lbl}" ${st === 'booked' || st === 'past' ? 'disabled' : ''}>${d}</button>`;
    }
    return `<div class="avail-month"><b>${MON[m]} ${y}</b><div class="avail-grid">${cells}</div></div>`;
  };
  box.innerHTML = `<div class="avail-months">${month(0)}${month(1)}</div>
    <div class="avail-legend"><span><i style="background:var(--surface-2)"></i>Tersedia</span><span><i style="background:rgba(242,184,75,.35)"></i>Sedang ditahan (bisa antre)</span><span><i style="border:1px solid #3c4556"></i>Sudah dipesan</span></div>`;
  const mark = (d) => $$('[data-d]', box).forEach((b) => b.classList.toggle('sel', b.dataset.d === d));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b || b.disabled) return;
    $('#i-date').value = b.dataset.d;
    $('#i-date').dispatchEvent(new Event('change', { bubbles: true }));
    mark(b.dataset.d);
    toast(`Tanggal ${fmtDate(b.dataset.d)} dipilih${b.classList.contains('held') ? ' (sedang ditahan tamu lain, kamu masuk antrean)' : ''}`);
    if (matchMedia('(max-width: 960px)').matches) $('[data-inquiry]').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#i-date').addEventListener('change', () => mark($('#i-date').value));
}

// Form penawaran
const form = $('[data-inquiry]');
$('#i-pkg').innerHTML = v.packages.map(([l, p]) => `<option value="${esc(l)}">${esc(l)} · ${rupiahShort(p)}</option>`).join('');
$('#i-kind').innerHTML = [...new Set([...v.kinds, ...EVENT_KINDS])].map((k) => `<option>${esc(k)}</option>`).join('');
$('#i-date').min = todayISO(1);
renderAvailability();
$('[data-trust]').innerHTML = [['shield', 'Harga final dikonfirmasi venue sebelum kamu membayar apa pun'], ['wallet', 'DP baru dibayar setelah kamu setuju penawaran'], ['clock', `Venue membalas ${v.response.replace('<', 'dalam kurang dari')}`]]
  .map(([ic, t]) => `<li>${ICON[ic]}<span>${esc(t)}</span></li>`).join('');
const p0 = params();
if (p0.date) $('#i-date').value = p0.date;
if (p0.guests) $('#i-guests').value = p0.guests;
$('#i-guests').max = v.standing;

const step1 = $('[data-step="1"]', form), step2 = $('[data-step="2"]', form);
function goStep(n) {
  step1.hidden = n !== 1; step2.hidden = n !== 2;
  $$('[data-sm]', form).forEach((x) => x.classList.toggle('on', +x.dataset.sm === n));
  (n === 2 ? $('#i-name') : $('#i-pkg')).focus();
}
$('[data-next]', form).addEventListener('click', () => {
  if (!validate(step1)) return;
  if (CONFIG.live) { liveQuote(); return; }
  if (+$('#i-guests').value > v.standing) { toast(`Kapasitas maksimal ${num(v.standing)} tamu`); return; }
  $('[data-recap]', form).innerHTML = `<b>${esc($('#i-pkg').value)}</b> · ${fmtDate($('#i-date').value)} · ${num($('#i-guests').value)} tamu · ${esc($('#i-kind').value)}`;
  goStep(2);
});
$('[data-back]', form).addEventListener('click', () => goStep(1));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (CONFIG.live) { liveRequest(); return; }
  if (!validate(form)) return;
  const d = formData(form);
  if (+d.guests > v.standing) { toast(`Kapasitas maksimal ${num(v.standing)} tamu`); return; }
  const code = refCode('VNU');
  store.addActivity({ type: 'venue', code, title: v.name, detail: `${d.package} · ${fmtDate(d.date)} · ${d.guests} tamu`, link: `venue/detail.html?id=${v.id}`, status: 'Demo — belum dikirim' });
  modal(`<div class="success-ic">${ICON.check}</div>
    <h2 style="font-size:1.5rem">Permintaan penawaran dibuat (demo)</h2>
    <p class="muted">Pada versi live, permintaan ini dikirim ke <b>${esc(v.name)}</b>. Venue membalas lewat WhatsApp dan email dengan penawaran harga. DP baru dibayar setelah kamu setuju.</p>
    <div><span class="xs muted">Kode referensi</span><br><span class="ref-code">${code}</span></div>
    <div class="card-panel stack" style="gap:6px;padding:16px">
      <div class="sum-row"><span>Paket</span><b>${esc(d.package)}</b></div>
      <div class="sum-row"><span>Tanggal</span><b>${fmtDate(d.date)}</b></div>
      <div class="sum-row"><span>Tamu</span><b>${num(d.guests)} · ${esc(d.kind)}</b></div>
      <div class="sum-row"><span>Kontak</span><b>${esc(d.name)} · ${esc(d.whatsapp)}</b></div>
    </div>
    ${demoNote('Permintaan ini')}
    <div class="row"><a class="btn btn-primary" href="${url('saya/')}">Lihat aktivitas saya</a><button class="btn btn-ghost" data-close>Tutup</button></div>`);
  form.reset();
  $('#i-pkg').selectedIndex = 0;
  step1.hidden = false; step2.hidden = true;
  $$('[data-sm]', form).forEach((x) => x.classList.toggle('on', x.dataset.sm === '1'));
});

$('[data-share]').addEventListener('click', async () => {
  try { if (navigator.share) await navigator.share({ title: v.name, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast('Tautan disalin'); } } catch { /* dibatalkan */ }
});
const saveBtn = $('[data-save]');
const paintSave = () => (saveBtn.textContent = store.isFav(v.id) ? '♥ Tersimpan' : 'Simpan');
paintSave();
saveBtn.addEventListener('click', () => { const on = store.toggleFav(v.id); paintSave(); toast(on ? 'Disimpan ke favorit' : 'Dihapus dari favorit'); });

// ---------- Mode live: paket, harga & jadwal dari database; permintaan dikirim ke venue ----------
let liveV = null, quote = null;
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
const wib = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`);
function livePeriod() {
  const date = $('#i-date').value, s = $('#i-start').value, e = $('#i-end').value;
  const start = wib(date, s);
  let end = wib(date, e);
  if (end <= start) end = new Date(end.getTime() + 86400e3); // selesai lewat tengah malam
  return { start, end };
}
async function initLiveVenue() {
  const { be } = await import('../core/live-booking.js');
  try { liveV = await be.rpc('venue_live', { p_slug: v.id }); } catch (err) { toast(err.friendly || 'Gagal memuat data venue'); return; }
  if (!liveV?.space) return;
  $('#i-pkg').innerHTML = liveV.packages.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${rupiahShort(p.price)}${p.unit === 'per_pax' ? '/pax' : p.unit === 'per_hour' ? '/jam' : p.unit === 'per_day' ? '/hari' : ''}</option>`).join('')
    + (liveV.space.price_per_hour || liveV.space.price_per_day ? '<option value="">Sewa ruang saja (tarif standar)</option>' : '');
  $('#i-date').closest('.form-grid').insertAdjacentHTML('afterend', `<div class="form-grid">
    <div class="field"><label for="i-start">Jam mulai (WIB)</label><select class="input" id="i-start">${HOURS.map((h) => `<option${h === '10:00' ? ' selected' : ''}>${h}</option>`).join('')}</select></div>
    <div class="field"><label for="i-end">Jam selesai (WIB)</label><select class="input" id="i-end">${HOURS.map((h) => `<option${h === '22:00' ? ' selected' : ''}>${h}</option>`).join('')}</select></div></div>
    <p class="xs muted" data-busy></p>`);
  $('#i-guests').max = liveV.space.capacity || v.standing;
  const agree = form.querySelector('[name=agree]')?.nextElementSibling;
  if (agree) agree.innerHTML = 'Saya mengerti permintaan ini dikirim ke venue untuk disetujui. Deposit dibayar setelah venue menyetujui.<span class="err" style="display:block"></span>';
  $('button[type=submit]', form).textContent = 'Kirim permintaan ke venue';
  const busy = liveV.busy.filter((b) => b.kind !== 'held');
  if (busy.length) $('[data-busy]').textContent = 'Tanggal terisi: ' + [...new Set(busy.map((b) => fmtDate(new Date(b.starts_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }))))].slice(0, 6).join(', ');
  import('../core/live-booking.js').then(async ({ be: b }) => {
    const u = await b.getUser(); if (!u) return;
    if (!$('#i-email').value) $('#i-email').value = u.email;
    const p = await b.getProfile().catch(() => null);
    if (p?.full_name && !$('#i-name').value) $('#i-name').value = p.full_name;
  });
}
async function liveQuote() {
  if (!liveV?.space) { toast('Data venue belum termuat, coba lagi'); return; }
  const { be, bookingError } = await import('../core/live-booking.js');
  const { start, end } = livePeriod();
  const overlap = liveV.busy.some((b) => new Date(b.starts_at) < end && new Date(b.ends_at) > start);
  try {
    quote = await be.rpc('quote_venue', { p_space_id: liveV.space.id, p_starts: start.toISOString(), p_ends: end.toISOString(), p_package_id: $('#i-pkg').value || null, p_guest_count: +$('#i-guests').value });
  } catch (err) { toast(bookingError(err)); return; }
  $('[data-recap]', form).innerHTML = `<b>${esc($('#i-pkg').selectedOptions[0]?.textContent || '')}</b><br>${fmtDate($('#i-date').value)} · ${$('#i-start').value}–${$('#i-end').value} WIB · ${num($('#i-guests').value)} tamu
    <div class="sum-row mt-1"><span>Perkiraan total</span><b>${rupiah(quote.subtotal)}</b></div>
    <div class="sum-row"><span>Deposit ${quote.deposit_pct}% (setelah disetujui)</span><b>${rupiah(quote.deposit)}</b></div>
    ${overlap ? '<div class="notice warn mt-1">Jadwal ini bentrok dengan booking lain. Pilih tanggal/jam lain.</div>' : ''}`;
  goStep(2);
}
async function liveRequest() {
  if (!validate(form)) return;
  const lb = await import('../core/live-booking.js');
  await lb.ensureLogin();
  const d = formData(form);
  const { start, end } = livePeriod();
  const scope = `venue:${liveV.space.id}:${start.toISOString()}:${end.toISOString()}`;
  const btn = $('button[type=submit]', form); btn.disabled = true;
  try {
    const r = await lb.be.rpc('request_venue_booking', {
      p_space_id: liveV.space.id, p_starts: start.toISOString(), p_ends: end.toISOString(), p_guest_count: +d.guests,
      p_idempotency_key: lb.idemKey(scope), p_package_id: d.package || null, p_contact_name: d.name.trim(), p_contact_phone: lb.normPhone(d.whatsapp),
      p_notes: [d.kind, d.note].filter(Boolean).join(' · ').slice(0, 1000),
    });
    lb.clearIdem(scope);
    location.assign(lb.orderUrl(r.booking_id));
  } catch (err) { toast(lb.bookingError(err)); btn.disabled = false; }
}
if (CONFIG.live) initLiveVenue();

// Venue serupa
const related = VENUES.filter((x) => x.id !== v.id).sort((a, b) => (b.type === v.type) - (a.type === v.type) || (b.city === v.city) - (a.city === v.city)).slice(0, 4);
$('[data-related]').innerHTML = related.map(venueCard).join('');
observeReveal();

// Tur 3D
const holder = $('[data-pov]');
const viewsWrap = $('[data-views]');
if (v.fromDb) {
  holder.style.minHeight = '0';
  holder.innerHTML = `<div class="notice info">Tur 3D belum tersedia untuk venue ini. Lihat foto dari pengelola di atas, atau ajukan kunjungan lokasi.</div>`;
} else whenVisible(holder, async () => {
  let views;
  const pov = await mountPov(holder, {
    build: (s) => {
      if (v.pov === 'stadium') {
        const map = SEATMAPS.stadium, w = s.buildStadium(map, { court: v.type === 'stadium' && v.id.includes('arena') });
        const ids = ['TIM-A13', 'BAR-E13', 'UTA-A7', 'TIM-E2'];
        const names = ['Tribun VIP tengah, baris depan', 'Tribun seberang, baris atas', 'Tribun ujung lapangan', 'Pojok tribun VIP'];
        views = ids.map((id, i) => ({ id, label: names[i], ...w.eyeFor(id) })).filter((x) => x.eye);
        return w;
      }
      if (v.pov === 'concert') {
        const w = s.buildConcert(SEATMAPS.arena);
        const fa = SEATMAPS.arena.sections[0];
        views = [{ id: 'ga', label: 'Area festival depan', ...w.eyeForGA(fa) }, { id: 'A1-A5', label: 'VIP duduk', ...w.eyeFor('A1-A5') }, { id: 'C2-F7', label: 'Tribun belakang', ...w.eyeFor('C2-F7') }];
        return w;
      }
      if (v.pov === 'club') {
        const club = CLUBS.find((c) => c.type === (v.type === 'outdoor' ? 'rooftop' : 'lounge'));
        const w = s.buildClub(club);
        views = club.plan.tables.filter((t, i) => i % 4 === 0).slice(0, 4).map((t) => ({ id: t.id, label: `Area ${t.id}`, ...w.eyeFor(t) }));
        return w;
      }
      const w = s.buildBallroom({ layout: 'banquet' });
      views = w.views;
      return w;
    },
  });
  if (!pov) return;
  viewsWrap.innerHTML = views.map((x, i) => `<button class="chip" data-v="${i}" aria-pressed="${i === 0}">${esc(x.label)}</button>`).join('');
  const go = (i) => { pov.go(views[i]); pov.info(`<b>${esc(views[i].label)}</b>${views[i].sub ? ' · ' + esc(views[i].sub) : ''}`); $$('.chip', viewsWrap).forEach((c) => c.setAttribute('aria-pressed', String(+c.dataset.v === i))); };
  viewsWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) go(+b.dataset.v); });
  setTimeout(() => go(v.pov === 'ballroom' ? 1 : 0), 300);
});
