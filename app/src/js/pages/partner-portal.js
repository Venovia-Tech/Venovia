// Dashboard mitra (mode live). Semua akses dibatasi di server: RLS + fungsi yang memeriksa keanggotaan mitra.
// Frontend hanya menampilkan; angka keuangan dihitung database dari transaksi nyata.
import { $, $$, esc, url } from '../core/util.js';
import { toast } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';
import { fmtDT, fmtD, money, badge, kpis, table, form, values, slugify, errMsg, BOOKING_STATUS, LISTING_STATUS, PARTNER_STATUS, PILLAR_LABEL } from '../core/dash.js';

const body = $('[data-portal-body]');

const PARTNER_TYPES = [['venue_owner', 'Pemilik venue / gedung'], ['hotel', 'Hotel'], ['ballroom', 'Ballroom / convention'], ['club_lounge', 'Klub / lounge / bar'], ['event_organizer', 'Penyelenggara acara (EO)'], ['promoter', 'Promotor']];
const CITY_OPTS = [['jakarta', 'Jakarta'], ['bali', 'Bali'], ['bandung', 'Bandung'], ['surabaya', 'Surabaya'], ['yogyakarta', 'Yogyakarta']];
const DOC_TYPES = [['ktp', 'KTP penanggung jawab'], ['npwp', 'NPWP'], ['nib', 'NIB'], ['akta', 'Akta perusahaan'], ['izin_usaha', 'Izin usaha'], ['rekening', 'Buku rekening'], ['lainnya', 'Lainnya']];
const VENUE_CATS = [['ballroom', 'Ballroom'], ['hotel', 'Hotel'], ['convention_hall', 'Convention hall'], ['wedding', 'Wedding'], ['stadium', 'Stadion'], ['arena', 'Arena'], ['meeting_room', 'Ruang rapat'], ['private_space', 'Ruang privat'], ['outdoor', 'Outdoor']];
const CLUB_TYPES = [['club', 'Klub'], ['lounge', 'Lounge'], ['bar', 'Bar'], ['rooftop', 'Rooftop']];
const EVENT_CATS = [['konser', 'Konser'], ['festival', 'Festival'], ['olahraga', 'Olahraga'], ['pertunjukan', 'Pertunjukan'], ['nightlife', 'Nightlife'], ['konferensi', 'Konferensi'], ['lainnya', 'Lainnya']];
const TABLE_CATS = [['vip', 'VIP'], ['stage', 'Dekat panggung'], ['sofa', 'Sofa'], ['regular', 'Reguler'], ['bar', 'Bar']];
const SEATING = [['general_admission', 'Berdiri / bebas'], ['seated', 'Kursi bernomor'], ['mixed', 'Campuran']];
const PKG_UNITS = [['per_event', 'Per acara'], ['per_day', 'Per hari'], ['per_hour', 'Per jam'], ['per_pax', 'Per orang']];
const TABS = [['ringkasan', 'Ringkasan'], ['pesanan', 'Pesanan'], ['listing', 'Listing'], ['laporan', 'Laporan & settlement'], ['profil', 'Profil & verifikasi']];
const KIND = {
  venue: { table: 'venues', label: 'Venue', name: 'name', pillar: 'venue_rental', detail: 'venue/detail.html?id=' },
  club: { table: 'clubs', label: 'Klub / lounge', name: 'name', pillar: 'table_reservation', detail: 'meja/detail.html?id=' },
  event: { table: 'events', label: 'Acara', name: 'title', pillar: 'event_ticket', detail: 'acara/detail.html?id=' },
};

let be, sb, partner, partners;
const rpc = (fn, args) => be.rpc(fn, args);
const q = async (p) => { const { data, error } = await p; if (error) throw error; return data; };
const notice = (cls, html) => `<div class="notice ${cls}">${html}</div>`;
const failBox = (err) => notice('warn', `${esc(errMsg(err))} <button class="link" type="button" data-reload>Muat ulang</button>`);
const toLocalInput = (ts) => (ts ? new Date(new Date(ts).getTime() + 7 * 3600e3).toISOString().slice(0, 16) : '');
const fromLocalInput = (v) => (v ? new Date(v + ':00+07:00').toISOString() : null);
const csv = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);

// Pasang handler submit + validasi wajib + status tombol
function onSubmit(formEl, handler) {
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    let ok = true;
    $$('[data-req]', formEl).forEach((el) => {
      const bad = !String(el.value || '').trim();
      el.closest('.field')?.querySelector('.err')?.replaceChildren(bad ? el.dataset.req : '');
      el.setAttribute('aria-invalid', bad);
      if (bad) ok = false;
    });
    if (!ok) return;
    const btn = $('button[type="submit"]', formEl);
    btn.disabled = true;
    try { await handler(values(formEl)); } catch (err) { toast(errMsg(err)); } finally { btn.disabled = false; }
  });
}

if (!CONFIG.live) {
  body.innerHTML = `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><h1 style="font-size:1.3rem">Dashboard mitra aktif di lingkungan uji (staging)</h1>
    <p class="small">Situs ini versi demo, jadi belum ada akun mitra sungguhan. Untuk mendaftar sebagai mitra, isi formulir pendaftaran venue.</p>
    <a class="btn btn-primary btn-sm" href="${url('mitra/')}">Daftarkan venue</a></div>`;
} else start();

async function start() {
  be = await import('../core/backend.js');
  await be.requireUser();
  sb = await be.getClient();
  body.addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) location.reload(); });
  try {
    partners = await rpc('my_partners');
  } catch (err) { body.innerHTML = failBox(err); return; }
  if (!partners.length) return onboarding();
  const saved = localStorage.getItem('vn-partner');
  partner = partners.find((p) => p.id === saved) || partners[0];
  shell();
}

// ---------- Pendaftaran mitra baru ----------
function onboarding() {
  body.innerHTML = `<div class="dash-head"><div><h1 style="font-size:clamp(1.8rem,4vw,2.4rem)">Daftar sebagai mitra</h1>
      <p class="muted small">Langkah 1 dari 3: data usaha. Berikutnya unggah dokumen, lalu tim VENOVIA memverifikasi (biasanya 1–2 hari kerja).</p></div></div>
    <div class="card-panel mt-2">${form([
      { n: 'type', l: 'Jenis usaha', t: 'select', o: PARTNER_TYPES, req: true },
      { n: 'display_name', l: 'Nama usaha (tampil ke tamu)', req: true, attrs: 'maxlength="120"' },
      { n: 'city_id', l: 'Kota', t: 'select', o: CITY_OPTS },
      { n: 'email', l: 'Email usaha', t: 'email', req: true },
      { n: 'phone', l: 'Nomor WhatsApp usaha', t: 'tel', req: true, hint: 'Contoh 081234567890' },
    ], {}, { submit: 'Buat akun mitra', attrs: 'data-onboard' })}</div>`;
  onSubmit($('[data-onboard]'), async (v) => {
    const phone = v.phone.replace(/[^0-9+]/g, '').replace(/^0/, '+62');
    const slug = slugify(v.display_name) + '-' + Math.random().toString(36).slice(2, 6);
    const id = await rpc('register_partner', { p_type: v.type, p_display_name: v.display_name, p_slug: slug, p_email: v.email, p_phone: phone, p_city_id: v.city_id });
    localStorage.setItem('vn-partner', id);
    toast('Akun mitra dibuat. Lanjutkan dengan dokumen verifikasi.');
    location.hash = 'profil';
    location.reload();
  });
}

// ---------- Kerangka dashboard ----------
function shell() {
  const verified = partner.status === 'verified';
  body.innerHTML = `<div class="dash-head">
      <div><h1 style="font-size:clamp(1.8rem,4vw,2.4rem)">${esc(partner.display_name)}</h1>
        <p class="small muted">${badge(PARTNER_STATUS, partner.status)} · peran kamu: ${esc(partner.role)}</p></div>
      <div class="btn-row">${partners.length > 1 ? `<label class="sr-only" for="p-switch">Pilih mitra</label><select class="input" id="p-switch" data-switch style="width:auto">${partners.map((p) => `<option value="${p.id}"${p.id === partner.id ? ' selected' : ''}>${esc(p.display_name)}</option>`).join('')}</select>` : ''}
        <a class="btn btn-ghost btn-sm" href="${url('mitra/scan.html')}">Pindai QR check-in</a></div>
    </div>
    ${verified ? '' : notice('warn', partner.status === 'submitted' ? '<b>Menunggu verifikasi.</b> Kamu sudah bisa menyiapkan listing sebagai draf. Listing baru bisa dikirim untuk ditinjau setelah akun terverifikasi.'
      : `<b>Akun belum diverifikasi.</b> Lengkapi profil dan unggah dokumen di tab <button class="link" type="button" data-go="profil">Profil & verifikasi</button>.${partner.status_note ? ' Catatan tim: ' + esc(partner.status_note) : ''}`)}
    <div class="acct-tabs mt-3" role="tablist">${TABS.map(([id, l]) => `<button class="chip" type="button" role="tab" data-tab="${id}" aria-selected="false" aria-pressed="false">${l}</button>`).join('')}</div>
    ${TABS.map(([id]) => `<section class="mt-3" data-panel="${id}" role="tabpanel" hidden></section>`).join('')}`;
  $('[data-switch]')?.addEventListener('change', (e) => { localStorage.setItem('vn-partner', e.target.value); location.reload(); });
  body.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) show(g.dataset.go); });
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  show(location.hash.slice(1) || 'ringkasan');
}

function show(id) {
  if (!TABS.some(([t]) => t === id)) id = 'ringkasan';
  $$('[data-tab]').forEach((b) => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on); });
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
  history.replaceState(null, '', '#' + id);
  load(id);
}
async function load(id) {
  const el = $(`[data-panel="${id}"]`);
  el.innerHTML = '<p class="muted small">Memuat…</p>';
  try { await PANELS[id](el); } catch (err) { el.innerHTML = failBox(err); }
}

const PANELS = {
  // ---------- Ringkasan ----------
  async ringkasan(el) {
    const d = await rpc('partner_dashboard', { p_partner_id: partner.id });
    const cnt = (o) => Object.entries(o || {}).map(([s, n]) => `${LISTING_STATUS[s]?.[1] || s}: ${n}`).join(' · ') || 'belum ada';
    el.innerHTML = `${kpis([
      [d.pending_requests, 'Permintaan venue menunggu jawaban'], [d.upcoming, 'Pesanan terkonfirmasi mendatang'],
      [d.awaiting_payment, 'Menunggu pembayaran tamu'], [d.checkins_today, 'Check-in hari ini'],
    ])}
    <h2 class="mt-3" style="font-size:1.1rem">Bulan ini</h2>
    ${kpis([[money(d.month_gross), 'Pendapatan kotor (sudah dibayar)'], [d.month_bookings, 'Pesanan terkonfirmasi'], [d.month_tickets, 'Tiket terbit'], [money(d.month_commission), 'Komisi VENOVIA'], [money(d.unsettled_net), 'Belum disetor ke kamu (bersih)']])}
    <div class="card-panel mt-3 small"><b>Listing</b><p class="muted mt-1">Venue: ${esc(cnt(d.listings?.venues))}<br>Klub: ${esc(cnt(d.listings?.clubs))}<br>Acara: ${esc(cnt(d.listings?.events))}</p></div>
    <p class="xs muted mt-2">Semua angka dihitung dari transaksi di database. Pendapatan = jumlah dibayar tamu dikurangi refund.</p>`;
  },

  // ---------- Pesanan ----------
  async pesanan(el) {
    el.innerHTML = `<form class="row" data-bfilter style="gap:8px;flex-wrap:wrap">
        <select class="input" name="status" style="width:auto" aria-label="Status"><option value="">Semua status</option>${Object.entries(BOOKING_STATUS).map(([k, [, l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <select class="input" name="pillar" style="width:auto" aria-label="Jenis"><option value="">Semua jenis</option>${Object.entries(PILLAR_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <input class="input" name="q" placeholder="Cari kode / nama tamu" style="width:auto;flex:1;min-width:160px" aria-label="Cari">
        <button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form>
      <div class="mt-2" data-blist></div>`;
    const f = $('[data-bfilter]', el), list = $('[data-blist]', el);
    const run = async () => {
      list.innerHTML = '<p class="muted small">Memuat…</p>';
      const v = values(f);
      try {
        const r = await rpc('partner_bookings', { p_partner_id: partner.id, p_status: v.status, p_pillar: v.pillar, p_q: v.q, p_limit: 100, p_offset: 0 });
        list.innerHTML = `<p class="xs muted">${r.total} pesanan</p>` + table(r.items, [
          { h: 'Kode', f: (b) => `<b>${esc(b.reference)}</b><br><span class="xs muted">${esc(PILLAR_LABEL[b.pillar])}</span>` },
          { h: 'Listing', f: (b) => `${esc(b.listing || '')}<br><span class="xs muted">${esc(b.items || '')}</span>` },
          { h: 'Jadwal', f: (b) => fmtDT(b.starts_at) },
          { h: 'Tamu', f: (b) => `${esc(b.contact_name || '')}<br><span class="xs muted">${esc(b.contact_phone || '')} · ${b.guest_count || '–'} org</span>` },
          { h: 'Dibayar', f: (b) => `${money(b.amount_paid)}${b.amount_refunded ? `<br><span class="xs muted">refund ${money(b.amount_refunded)}</span>` : ''}${b.commission != null ? `<br><span class="xs muted">komisi ${money(b.commission)}</span>` : ''}` },
          { h: 'Status', f: (b) => badge(BOOKING_STATUS, b.status) + (b.checked_in ? `<br><span class="xs muted">${b.checked_in} check-in</span>` : '') },
          { h: 'Aksi', f: actions },
        ], 'Belum ada pesanan dengan filter ini.');
      } catch (err) { list.innerHTML = failBox(err); }
    };
    function actions(b) {
      const a = [];
      if (b.status === 'pending' && b.pillar === 'venue_rental') a.push(`<button class="btn btn-primary btn-sm" type="button" data-act="approve" data-id="${b.id}">Terima</button>`, `<button class="btn btn-ghost btn-sm" type="button" data-act="reject" data-id="${b.id}">Tolak</button>`);
      if (b.status === 'confirmed' && b.starts_at && new Date(b.starts_at) < new Date()) a.push(`<button class="btn btn-ghost btn-sm" type="button" data-act="complete" data-id="${b.id}">Tandai selesai</button>`);
      if (['pending', 'held', 'awaiting_payment', 'confirmed'].includes(b.status) && !(b.status === 'confirmed' && b.starts_at && new Date(b.starts_at) <= new Date()))
        a.push(`<button class="btn btn-ghost btn-sm" type="button" data-act="cancel" data-id="${b.id}">Batalkan</button>`);
      return a.length ? `<div class="btn-row" style="gap:6px">${a.join('')}</div>` : '<span class="xs muted">–</span>';
    }
    f.addEventListener('submit', (e) => { e.preventDefault(); run(); });
    list.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const { act, id } = btn.dataset;
      if (act === 'reject' || act === 'cancel') {
        const cell = btn.closest('td');
        cell.innerHTML = `<form class="stack" data-reason style="gap:6px"><input class="input" name="reason" placeholder="Alasan (dikirim ke tamu)" required minlength="3" aria-label="Alasan">
          <div class="btn-row" style="gap:6px"><button class="btn btn-primary btn-sm" type="submit">${act === 'reject' ? 'Kirim penolakan' : 'Batalkan pesanan'}</button><button class="btn btn-ghost btn-sm" type="button" data-cancel-reason>Batal</button></div></form>`;
        $('[data-cancel-reason]', cell).onclick = run;
        $('[data-reason]', cell).onsubmit = async (ev) => {
          ev.preventDefault();
          const reason = ev.target.reason.value.trim();
          if (reason.length < 3) return toast('Tulis alasan minimal 3 huruf.');
          try {
            if (act === 'reject') await rpc('partner_respond_venue_request', { p_booking_id: id, p_approve: false, p_note: reason });
            else await rpc('cancel_booking', { p_booking_id: id, p_reason: reason });
            toast(act === 'reject' ? 'Permintaan ditolak.' : 'Pesanan dibatalkan. Refund (bila ada) diproses tim VENOVIA.');
            run();
          } catch (err) { toast(errMsg(err)); }
        };
        return;
      }
      btn.disabled = true;
      try {
        if (act === 'approve') { await rpc('partner_respond_venue_request', { p_booking_id: id, p_approve: true, p_note: null, p_payment_window_hours: 48 }); toast('Diterima. Tamu punya 48 jam untuk membayar deposit.'); }
        if (act === 'complete') { await rpc('complete_booking', { p_booking_id: id }); toast('Pesanan ditandai selesai.'); }
        run();
      } catch (err) { btn.disabled = false; toast(errMsg(err)); }
    });
    run();
  },

  // ---------- Listing ----------
  async listing(el) {
    const [venues, clubs, events] = await Promise.all([
      q(sb.from('venues').select('id, slug, name, status, moderation_note, updated_at').eq('partner_id', partner.id).order('updated_at', { ascending: false })),
      q(sb.from('clubs').select('id, slug, name, status, moderation_note, updated_at').eq('partner_id', partner.id).order('updated_at', { ascending: false })),
      q(sb.from('events').select('id, slug, title, status, moderation_note, starts_at').eq('partner_id', partner.id).order('starts_at', { ascending: false })),
    ]);
    const rows = [...venues.map((r) => ({ ...r, kind: 'venue' })), ...clubs.map((r) => ({ ...r, kind: 'club' })), ...events.map((r) => ({ ...r, kind: 'event', name: r.title }))];
    el.innerHTML = `<div class="btn-row">${Object.entries(KIND).map(([k, d]) => `<button class="btn btn-ghost btn-sm" type="button" data-new="${k}">+ ${d.label}</button>`).join('')}</div>
      <div class="mt-2">${table(rows, [
        { h: 'Nama', f: (r) => `<b>${esc(r.name)}</b><br><span class="xs muted">${KIND[r.kind].label}</span>` },
        { h: 'Status', f: (r) => badge(LISTING_STATUS, r.status) + (r.moderation_note ? `<br><span class="xs muted">${esc(r.moderation_note)}</span>` : '') },
        { h: 'Aksi', f: (r) => `<div class="btn-row" style="gap:6px"><button class="btn btn-primary btn-sm" type="button" data-edit="${r.kind}:${r.id}">Kelola</button>${r.status === 'published' ? `<a class="btn btn-ghost btn-sm" href="${url(KIND[r.kind].detail + encodeURIComponent(r.slug))}">Lihat</a>` : ''}</div>` },
      ], 'Belum ada listing. Mulai dengan menambahkan venue, klub, atau acara.')}</div>
      <div class="mt-3" data-editor></div>`;
    const editor = $('[data-editor]', el);
    el.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => editListing(editor, b.dataset.new, null)));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { const [k, id] = b.dataset.edit.split(':'); editListing(editor, k, id); }));
  },

  // ---------- Laporan ----------
  async laporan(el) {
    const now = new Date(), from = new Date(now.getFullYear(), now.getMonth(), 1);
    const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    el.innerHTML = `<form class="row" data-range style="gap:8px;flex-wrap:wrap;align-items:flex-end">
        <div class="field"><label for="r-from">Dari</label><input class="input" type="date" id="r-from" name="from" value="${iso(from)}"></div>
        <div class="field"><label for="r-to">Sampai</label><input class="input" type="date" id="r-to" name="to" value="${iso(now)}"></div>
        <button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-report></div>`;
    const out = $('[data-report]', el);
    const run = async () => {
      const v = values($('[data-range]', el));
      const pf = new Date(v.from + 'T00:00:00+07:00').toISOString(), pt = new Date(v.to + 'T23:59:59+07:00').toISOString();
      out.innerHTML = '<p class="muted small">Memuat…</p>';
      try {
        const [perf, comm, payouts] = await Promise.all([
          rpc('partner_listing_performance', { p_partner_id: partner.id, p_from: pf, p_to: pt }),
          rpc('commission_report', { p_from: pf, p_to: pt, p_partner_id: partner.id }),
          partner.role === 'staff' ? Promise.resolve(null) : q(sb.from('payouts').select('id, period_start, period_end, gross_amount, commission_amount, refund_amount, net_amount, status, paid_at').eq('partner_id', partner.id).order('period_start', { ascending: false }).limit(50)),
        ]);
        out.innerHTML = `<h2 style="font-size:1.1rem">Performa listing</h2>${table(perf, [
            { h: 'Listing', f: (r) => `${esc(r.listing || '–')}<br><span class="xs muted">${esc(PILLAR_LABEL[r.pillar])}</span>` },
            { h: 'Terkonfirmasi', f: (r) => r.confirmed, cls: 'num' }, { h: 'Batal', f: (r) => r.cancelled, cls: 'num' }, { h: 'Kedaluwarsa', f: (r) => r.expired, cls: 'num' },
            { h: 'Tamu', f: (r) => r.guests, cls: 'num' }, { h: 'Pendapatan', f: (r) => money(r.gross), cls: 'num' },
          ], 'Belum ada pesanan di periode ini.')}
          <h2 class="mt-3" style="font-size:1.1rem">Komisi VENOVIA</h2>${table(comm, [
            { h: 'Jenis', f: (r) => esc(PILLAR_LABEL[r.pillar]) }, { h: 'Pesanan', f: (r) => r.bookings, cls: 'num' }, { h: 'Dasar komisi', f: (r) => money(r.base_total), cls: 'num' },
            { h: 'Berlaku', f: (r) => money(r.earned), cls: 'num' }, { h: 'Menunggu', f: (r) => money(r.pending), cls: 'num' }, { h: 'Batal', f: (r) => money(r.voided), cls: 'num' },
          ], 'Belum ada komisi di periode ini.')}
          <p class="xs muted mt-1">Komisi dihitung dengan tarif yang berlaku saat pesanan dibuat: tiket 5% dari harga tiket terjual, meja 10% dari deposit yang dibayar, sewa venue sesuai perjanjian. Komisi "menunggu" menjadi "berlaku" saat check-in/acara terlaksana.</p>
          <h2 class="mt-3" style="font-size:1.1rem">Settlement (pencairan)</h2>${payouts === null ? '<p class="small muted">Hanya pemilik/manajer yang bisa melihat settlement.</p>' : table(payouts, [
            { h: 'Periode', f: (r) => `${fmtD(r.period_start)} – ${fmtD(r.period_end)}` }, { h: 'Kotor', f: (r) => money(r.gross_amount), cls: 'num' },
            { h: 'Komisi', f: (r) => money(r.commission_amount), cls: 'num' }, { h: 'Refund', f: (r) => money(r.refund_amount), cls: 'num' }, { h: 'Bersih', f: (r) => `<b>${money(r.net_amount)}</b>`, cls: 'num' },
            { h: 'Status', f: (r) => esc({ draft: 'Disiapkan', approved: 'Disetujui', processing: 'Diproses', paid: 'Dibayar ' + fmtD(r.paid_at), failed: 'Gagal' }[r.status] || r.status) },
          ], 'Belum ada settlement. Settlement dibuat tim keuangan VENOVIA per periode.')}`;
      } catch (err) { out.innerHTML = failBox(err); }
    };
    $('[data-range]', el).addEventListener('submit', (e) => { e.preventDefault(); run(); });
    run();
  },

  // ---------- Profil & verifikasi ----------
  async profil(el) {
    const manager = partner.role !== 'staff';
    const [p, docs] = await Promise.all([
      q(sb.from('partners').select('display_name, legal_name, email, phone, city_id, address, tax_id, bank_name, bank_account_name, bank_account_last4, status, status_note').eq('id', partner.id).single()),
      manager ? q(sb.from('partner_documents').select('id, doc_type, storage_path, status, review_note, created_at').eq('partner_id', partner.id).order('created_at', { ascending: false })) : [],
    ]);
    const canSubmit = ['draft', 'rejected'].includes(p.status) && manager;
    el.innerHTML = `<div class="card-panel"><h2 style="font-size:1.1rem">Data usaha</h2>
        ${form([
          { n: 'display_name', l: 'Nama usaha (tampil ke tamu)', req: true }, { n: 'legal_name', l: 'Nama badan usaha / pemilik (sesuai dokumen)', req: true },
          { n: 'email', l: 'Email usaha', t: 'email', req: true }, { n: 'phone', l: 'Nomor WhatsApp', t: 'tel', req: true },
          { n: 'city_id', l: 'Kota', t: 'select', o: CITY_OPTS }, { n: 'address', l: 'Alamat', full: true },
          { n: 'tax_id', l: 'NPWP' }, { n: 'bank_name', l: 'Bank untuk pencairan' }, { n: 'bank_account_name', l: 'Nama pemilik rekening' },
          { n: 'bank_account_last4', l: '4 digit terakhir rekening', hint: 'Nomor lengkap dikirim lewat dokumen "Buku rekening", tidak disimpan di sini.', attrs: 'maxlength="4" inputmode="numeric"' },
        ], p, { submit: 'Simpan data usaha', attrs: 'data-profile' })}</div>
      ${manager ? `<div class="card-panel mt-3"><h2 style="font-size:1.1rem">Dokumen verifikasi</h2>
        <p class="small muted">Disimpan privat. Hanya pengelola akun ini dan tim verifikasi VENOVIA yang bisa membukanya. Minimal satu dokumen (KTP/NIB disarankan).</p>
        ${table(docs, [
          { h: 'Jenis', f: (d) => esc(DOC_TYPES.find(([k]) => k === d.doc_type)?.[1] || d.doc_type) },
          { h: 'Diunggah', f: (d) => fmtDT(d.created_at) },
          { h: 'Status', f: (d) => esc({ pending: 'Menunggu', accepted: 'Diterima', rejected: 'Ditolak' }[d.status]) + (d.review_note ? `<br><span class="xs muted">${esc(d.review_note)}</span>` : '') },
          { h: '', f: (d) => `<button class="link" type="button" data-open-doc="${esc(d.storage_path)}">Buka</button>` },
        ], 'Belum ada dokumen.')}
        <form class="row mt-2" data-upload style="gap:8px;flex-wrap:wrap;align-items:flex-end">
          <div class="field"><label for="d-type">Jenis dokumen</label><select class="input" id="d-type" name="doc_type">${DOC_TYPES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
          <div class="field"><label for="d-file">File (PDF/JPG/PNG, maks 10 MB)</label><input class="input" id="d-file" type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></div>
          <button class="btn btn-ghost btn-sm" type="submit">Unggah</button></form></div>` : ''}
      <div class="card-panel mt-3"><h2 style="font-size:1.1rem">Status verifikasi: ${badge(PARTNER_STATUS, p.status)}</h2>
        ${p.status_note ? `<p class="small mt-1">Catatan tim: ${esc(p.status_note)}</p>` : ''}
        ${canSubmit ? `<button class="btn btn-primary mt-2" type="button" data-submit-verif>Kirim untuk verifikasi</button>` : `<p class="small muted mt-1">${p.status === 'verified' ? 'Akun terverifikasi. Listing bisa dikirim untuk ditinjau.' : p.status === 'submitted' ? 'Sedang ditinjau tim VENOVIA.' : 'Hubungi tim VENOVIA lewat menu Bantuan.'}</p>`}</div>`;

    onSubmit($('[data-profile]', el), async (v) => {
      if (v.phone) v.phone = v.phone.replace(/[^0-9+]/g, '').replace(/^0/, '+62');
      await q(sb.from('partners').update(v).eq('id', partner.id));
      toast('Data usaha tersimpan.');
    });
    $('[data-upload]', el)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = e.target.file.files[0];
      if (!file) return toast('Pilih file dulu.');
      if (file.size > 10 * 1024 * 1024) return toast('File terlalu besar (maks 10 MB).');
      const btn = $('button[type="submit"]', e.target); btn.disabled = true;
      try {
        const path = `${partner.id}/${Date.now()}-${slugify(file.name.replace(/\.[^.]+$/, '')) || 'dokumen'}.${(file.name.split('.').pop() || 'pdf').toLowerCase()}`;
        const up = await sb.storage.from('partner-docs').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw up.error;
        const user = await be.getUser();
        await q(sb.from('partner_documents').insert({ partner_id: partner.id, doc_type: e.target.doc_type.value, storage_path: path, uploaded_by: user.id }));
        toast('Dokumen terunggah.');
        load('profil');
      } catch (err) { toast(errMsg(err)); btn.disabled = false; }
    });
    el.querySelectorAll('[data-open-doc]').forEach((b) => b.addEventListener('click', async () => {
      const { data, error } = await sb.storage.from('partner-docs').createSignedUrl(b.dataset.openDoc, 120);
      if (error) return toast(errMsg(error));
      window.open(data.signedUrl, '_blank', 'noopener');
    }));
    $('[data-submit-verif]', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await rpc('submit_partner_verification', { p_partner_id: partner.id }); toast('Terkirim. Tim VENOVIA akan meninjau.'); location.reload(); }
      catch (err) { e.target.disabled = false; toast(/document|dokumen/i.test(err.message) ? 'Unggah minimal satu dokumen dulu.' : /legal|email|phone/i.test(err.message) ? 'Lengkapi nama badan usaha, email, dan nomor WhatsApp dulu.' : errMsg(err)); }
    });
  },
};

// ================= Editor listing =================
const BASE_FIELDS = {
  venue: [
    { n: 'name', l: 'Nama venue', req: true }, { n: 'category', l: 'Kategori', t: 'select', o: VENUE_CATS },
    { n: 'city_id', l: 'Kota', t: 'select', o: CITY_OPTS }, { n: 'area', l: 'Area / kawasan' }, { n: 'address', l: 'Alamat', full: true },
    { n: 'description', l: 'Deskripsi', t: 'textarea', full: true, rows: 4 },
    { n: 'amenities', l: 'Fasilitas (pisahkan dengan koma)', full: true }, { n: 'event_kinds', l: 'Cocok untuk (koma)', full: true },
    { n: 'capacity_max', l: 'Kapasitas maksimal', t: 'number' }, { n: 'response_time', l: 'Waktu respons', hint: 'Contoh: dalam 24 jam' },
    { n: 'cancellation_policy', l: 'Kebijakan pembatalan', t: 'textarea', full: true },
  ],
  club: [
    { n: 'name', l: 'Nama klub / lounge', req: true }, { n: 'type', l: 'Tipe', t: 'select', o: CLUB_TYPES },
    { n: 'city_id', l: 'Kota', t: 'select', o: CITY_OPTS }, { n: 'area', l: 'Area / kawasan' }, { n: 'address', l: 'Alamat', full: true },
    { n: 'description', l: 'Deskripsi', t: 'textarea', full: true, rows: 4 }, { n: 'music', l: 'Genre musik (koma)', full: true },
    { n: 'dress_code', l: 'Dress code' }, { n: 'min_age', l: 'Usia minimal', t: 'number', d: 21 },
    { n: 'hold_minutes', l: 'Lama tahan meja saat bayar (menit)', t: 'number', d: 10 },
    { n: 'cancellation_policy', l: 'Kebijakan pembatalan', t: 'textarea', full: true },
  ],
  event: [
    { n: 'title', l: 'Judul acara', req: true }, { n: 'category', l: 'Kategori', t: 'select', o: EVENT_CATS },
    { n: 'city_id', l: 'Kota', t: 'select', o: CITY_OPTS }, { n: 'venue_name', l: 'Nama tempat', req: true }, { n: 'address', l: 'Alamat', full: true },
    { n: 'starts_at', l: 'Mulai', t: 'datetime-local', req: true }, { n: 'ends_at', l: 'Selesai', t: 'datetime-local', req: true },
    { n: 'sales_start', l: 'Penjualan dibuka (opsional)', t: 'datetime-local' }, { n: 'sales_end', l: 'Penjualan ditutup (opsional)', t: 'datetime-local' },
    { n: 'seating_mode', l: 'Jenis tempat', t: 'select', o: SEATING }, { n: 'min_age', l: 'Usia minimal (opsional)', t: 'number' },
    { n: 'description', l: 'Deskripsi', t: 'textarea', full: true, rows: 4 }, { n: 'lineup', l: 'Pengisi acara (koma)', full: true },
    { n: 'cancellation_policy', l: 'Kebijakan pembatalan / refund', t: 'textarea', full: true },
  ],
};
const ARRAY_FIELDS = ['amenities', 'event_kinds', 'music', 'lineup'];
const TIME_FIELDS = ['starts_at', 'ends_at', 'sales_start', 'sales_end'];

async function editListing(box, kind, id) {
  const K = KIND[kind];
  box.innerHTML = '<p class="muted small">Memuat…</p>';
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  let row = {};
  try { if (id) row = await q(sb.from(K.table).select('*').eq('id', id).single()); } catch (err) { box.innerHTML = failBox(err); return; }
  const vals = { ...row };
  ARRAY_FIELDS.forEach((f) => { if (Array.isArray(vals[f])) vals[f] = vals[f].join(', '); });
  TIME_FIELDS.forEach((f) => { if (vals[f]) vals[f] = toLocalInput(vals[f]); });
  const editable = !id || ['draft', 'rejected', 'published', 'pending_review'].includes(row.status);
  box.innerHTML = `<div class="card-panel">
      <div class="row" style="justify-content:space-between;gap:8px"><h2 style="font-size:1.2rem">${id ? 'Kelola' : 'Tambah'} ${K.label.toLowerCase()}${id ? ': ' + esc(row[K.name]) : ''}</h2>${id ? badge(LISTING_STATUS, row.status) : ''}</div>
      ${row.moderation_note ? notice('warn', 'Catatan tim: ' + esc(row.moderation_note)) : ''}
      ${row.status === 'published' ? notice('info', 'Listing sedang tayang. Perubahan langsung terlihat oleh tamu.') : ''}
      <div class="mt-2">${form(BASE_FIELDS[kind], vals, { submit: id ? 'Simpan perubahan' : 'Simpan sebagai draf', attrs: 'data-base' })}</div>
    </div><div data-sub></div>`;
  onSubmit($('[data-base]', box), async (v) => {
    ARRAY_FIELDS.forEach((f) => { if (f in v) v[f] = csv(v[f]); });
    TIME_FIELDS.forEach((f) => { if (f in v) v[f] = fromLocalInput(v[f]); });
    if (!editable) throw new Error('Listing yang diarsipkan tidak bisa diubah.');
    if (id) { await q(sb.from(K.table).update(v).eq('id', id)); toast('Tersimpan.'); editListing(box, kind, id); }
    else {
      v.partner_id = partner.id;
      v.slug = slugify(v[K.name]) + '-' + Math.random().toString(36).slice(2, 6);
      const created = await q(sb.from(K.table).insert(v).select('id').single());
      toast('Draf dibuat. Lengkapi detailnya di bawah.');
      editListing(box, kind, created.id);
    }
  });
  if (!id) return;
  const sub = $('[data-sub]', box);
  sub.innerHTML = `<div class="card-panel mt-3" data-media></div><div class="card-panel mt-3" data-inv></div><div class="card-panel mt-3" data-status></div>`;
  mediaSection($('[data-media]', sub), K, row);
  ({ venue: venueInventory, club: clubInventory, event: eventInventory })[kind]($('[data-inv]', sub), row);
  statusSection($('[data-status]', sub), K, row, () => { editListing(box, kind, id); load('listing'); });
}

function mediaSection(el, K, row) {
  const photos = Array.isArray(row.photos) ? row.photos : [];
  el.innerHTML = `<h3 style="font-size:1.05rem">Foto</h3>
    <p class="small muted">Gunakan foto asli tempat kamu. Foto pertama jadi sampul. JPG/PNG/WebP maks 8 MB.</p>
    <div class="row mt-1" style="gap:8px;flex-wrap:wrap">${[row.cover_url, ...photos.map((p) => p.url || p)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).map((u) => `<img src="${esc(u)}" alt="" loading="lazy" style="width:120px;height:80px;object-fit:cover;border-radius:10px">`).join('') || '<span class="small muted">Belum ada foto.</span>'}</div>
    <form class="row mt-2" data-photo style="gap:8px;align-items:flex-end"><div class="field"><label for="ph-file">Tambah foto</label><input class="input" id="ph-file" type="file" name="file" accept="image/jpeg,image/png,image/webp" required></div><button class="btn btn-ghost btn-sm" type="submit">Unggah</button></form>`;
  $('[data-photo]', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = e.target.file.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return toast('Foto terlalu besar (maks 8 MB).');
    const btn = $('button', e.target); btn.disabled = true;
    try {
      const path = `${partner.id}/${K.table}/${row.id}/${Date.now()}.${(file.name.split('.').pop() || 'jpg').toLowerCase()}`;
      const up = await sb.storage.from('listing-media').upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const publicUrl = sb.storage.from('listing-media').getPublicUrl(path).data.publicUrl;
      const patch = { photos: [...photos, { url: publicUrl }] };
      if (!row.cover_url) patch.cover_url = publicUrl;
      await q(sb.from(K.table).update(patch).eq('id', row.id));
      toast('Foto ditambahkan.');
      row.photos = patch.photos; if (patch.cover_url) row.cover_url = patch.cover_url;
      mediaSection(el, K, row);
    } catch (err) { toast(errMsg(err)); btn.disabled = false; }
  });
}

function statusSection(el, K, row, refresh) {
  const verified = partner.status === 'verified';
  const btns = [];
  if (['draft', 'rejected'].includes(row.status)) btns.push(verified ? `<button class="btn btn-primary" type="button" data-to="pending_review">Kirim untuk ditinjau</button>` : `<p class="small muted">Listing bisa dikirim untuk ditinjau setelah akun mitra terverifikasi.</p>`);
  if (row.status === 'pending_review') btns.push(`<button class="btn btn-ghost" type="button" data-to="draft">Tarik kembali ke draf</button>`);
  if (['draft', 'rejected', 'published', 'pending_review'].includes(row.status)) btns.push(`<button class="btn btn-ghost" type="button" data-to="archived">Arsipkan</button>`);
  if (row.status === 'archived') btns.push(`<button class="btn btn-ghost" type="button" data-to="draft">Pulihkan sebagai draf</button>`);
  el.innerHTML = `<h3 style="font-size:1.05rem">Status penayangan</h3>
    <p class="small muted">Listing tayang setelah ditinjau tim VENOVIA (foto, harga, dan info harus sesuai kenyataan). Mitra tidak bisa menayangkan sendiri.</p>
    <div class="btn-row mt-2">${btns.join('')}</div>`;
  el.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await q(sb.from(K.table).update({ status: b.dataset.to }).eq('id', row.id)); toast('Status diperbarui.'); refresh(); }
    catch (err) { b.disabled = false; toast(errMsg(err)); }
  }));
}

// ---------- Venue: ruang + paket ----------
async function venueInventory(el, venue) {
  const spaces = await q(sb.from('venue_spaces').select('*, venue_packages(*)').eq('venue_id', venue.id).order('created_at'));
  el.innerHTML = `<h3 style="font-size:1.05rem">Ruang & paket</h3>
    <p class="small muted">Tamu memilih ruang dan paket. Harga dan ketersediaan dihitung dari data ini, termasuk jeda bersih-bersih antar acara.</p>
    ${table(spaces, [
      { h: 'Ruang', f: (s) => `<b>${esc(s.name)}</b><br><span class="xs muted">${s.capacity_seated || '–'} duduk · ${s.capacity_standing || '–'} berdiri</span>` },
      { h: 'Harga', f: (s) => `${s.price_per_hour ? money(s.price_per_hour) + '/jam' : ''}${s.price_per_day ? '<br>' + money(s.price_per_day) + '/hari' : ''}<br><span class="xs muted">min ${s.min_hours} jam · DP ${s.deposit_pct}%</span>` },
      { h: 'Paket', f: (s) => (s.venue_packages || []).map((p) => `${esc(p.name)} (${money(p.price)} ${esc(PKG_UNITS.find(([k]) => k === p.unit)?.[1] || '')})`).join('<br>') || '<span class="xs muted">–</span>' },
      { h: '', f: (s) => `<button class="link" type="button" data-addpkg="${s.id}">+ paket</button> · <button class="link" type="button" data-toggle-space="${s.id}" data-active="${s.is_active}">${s.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>` },
    ], 'Belum ada ruang. Tambahkan minimal satu ruang supaya tamu bisa memesan.')}
    <details class="mt-2"><summary class="small"><b>+ Tambah ruang</b></summary><div class="mt-2">${form([
      { n: 'name', l: 'Nama ruang', req: true }, { n: 'capacity_seated', l: 'Kapasitas duduk', t: 'number' }, { n: 'capacity_standing', l: 'Kapasitas berdiri', t: 'number' },
      { n: 'size_m2', l: 'Luas (m²)', t: 'number' }, { n: 'price_per_hour', l: 'Harga per jam (Rp)', t: 'number' }, { n: 'price_per_day', l: 'Harga per hari (Rp)', t: 'number' },
      { n: 'min_hours', l: 'Minimal jam sewa', t: 'number', d: 4 }, { n: 'deposit_pct', l: 'Deposit (%)', t: 'number', d: 30 },
      { n: 'buffer_minutes', l: 'Jeda antar acara (menit)', t: 'number', d: 60 }, { n: 'requires_approval', l: 'Permintaan perlu persetujuan saya dulu', t: 'checkbox', d: true, full: true },
    ], {}, { submit: 'Tambah ruang', attrs: 'data-space' })}</div></details>
    <div data-pkgform></div>`;
  onSubmit($('[data-space]', el), async (v) => {
    if (!v.price_per_hour && !v.price_per_day) throw new Error('Isi harga per jam atau per hari.');
    await q(sb.from('venue_spaces').insert({ ...v, venue_id: venue.id }));
    const best = Math.max(v.capacity_seated || 0, v.capacity_standing || 0);
    const patch = {};
    if (best > (venue.capacity_max || 0)) patch.capacity_max = best;
    const pf = v.price_per_hour ? v.price_per_hour * (v.min_hours || 1) : v.price_per_day;
    if (pf && (!venue.price_from || pf < venue.price_from)) patch.price_from = pf;
    if (Object.keys(patch).length) { await q(sb.from('venues').update(patch).eq('id', venue.id)); Object.assign(venue, patch); }
    toast('Ruang ditambahkan.'); venueInventory(el, venue);
  });
  el.querySelectorAll('[data-toggle-space]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('venue_spaces').update({ is_active: b.dataset.active !== 'true' }).eq('id', b.dataset.toggleSpace)); venueInventory(el, venue); } catch (err) { toast(errMsg(err)); }
  }));
  el.querySelectorAll('[data-addpkg]').forEach((b) => b.addEventListener('click', () => {
    const holder = $('[data-pkgform]', el);
    holder.innerHTML = `<div class="card-panel mt-2"><b class="small">Paket baru untuk ${esc(spaces.find((s) => s.id === b.dataset.addpkg)?.name)}</b>${form([
      { n: 'name', l: 'Nama paket', req: true }, { n: 'price', l: 'Harga (Rp)', t: 'number', req: true }, { n: 'unit', l: 'Satuan', t: 'select', o: PKG_UNITS },
      { n: 'min_pax', l: 'Minimal orang (opsional)', t: 'number' }, { n: 'description', l: 'Deskripsi', full: true }, { n: 'includes', l: 'Termasuk (koma)', full: true },
    ], {}, { submit: 'Tambah paket', attrs: 'data-pkg' })}</div>`;
    onSubmit($('[data-pkg]', holder), async (v) => {
      v.includes = csv(v.includes);
      await q(sb.from('venue_packages').insert({ ...v, space_id: b.dataset.addpkg }));
      toast('Paket ditambahkan.'); venueInventory(el, venue);
    });
  }));
}

// ---------- Klub: meja + sesi malam ----------
async function clubInventory(el, club) {
  const [tables, sessions] = await Promise.all([
    q(sb.from('club_tables').select('*').eq('club_id', club.id).order('code')),
    q(sb.from('club_sessions').select('id, session_date, starts_at, ends_at, status, min_spend_multiplier').eq('club_id', club.id).gte('session_date', new Date().toISOString().slice(0, 10)).order('session_date').limit(60)),
  ]);
  el.innerHTML = `<h3 style="font-size:1.05rem">Meja</h3>
    <p class="small muted">Deposit dibayar tamu di muka dan dipotong dari minimum spend saat datang. Komisi VENOVIA 10% dari deposit yang dibayar (bukan dari minimum spend).</p>
    ${table(tables, [
      { h: 'Kode', f: (t) => `<b>${esc(t.code)}</b>` }, { h: 'Kategori', f: (t) => esc(TABLE_CATS.find(([k]) => k === t.category)?.[1] || t.category) },
      { h: 'Kapasitas', f: (t) => t.capacity, cls: 'num' }, { h: 'Min. spend', f: (t) => money(t.min_spend), cls: 'num' }, { h: 'Deposit', f: (t) => money(t.deposit_amount), cls: 'num' },
      { h: '', f: (t) => `<button class="link" type="button" data-toggle-table="${t.id}" data-active="${t.is_active}">${t.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>` },
    ], 'Belum ada meja.')}
    <details class="mt-2"><summary class="small"><b>+ Tambah meja</b></summary><div class="mt-2">${form([
      { n: 'code', l: 'Kode meja', req: true, hint: 'Huruf besar/angka, mis. VIP1', attrs: 'maxlength="12"' }, { n: 'category', l: 'Kategori', t: 'select', o: TABLE_CATS },
      { n: 'capacity', l: 'Kapasitas (orang)', t: 'number', req: true }, { n: 'min_spend', l: 'Minimum spend (Rp)', t: 'number', req: true },
      { n: 'deposit_amount', l: 'Deposit (Rp)', t: 'number', req: true, hint: 'Tidak boleh lebih dari minimum spend' },
    ], {}, { submit: 'Tambah meja', attrs: 'data-table' })}</div></details>
    <h3 class="mt-3" style="font-size:1.05rem">Jadwal buka (sesi)</h3>
    <p class="small muted">Meja hanya bisa dipesan pada sesi yang dibuka. ${sessions.length} sesi mendatang.</p>
    ${table(sessions.slice(0, 14), [
      { h: 'Tanggal', f: (s) => fmtD(s.starts_at) }, { h: 'Jam', f: (s) => `${fmtDT(s.starts_at).split(' ').pop()} – ${fmtDT(s.ends_at).split(' ').pop()}` },
      { h: 'Pengali min. spend', f: (s) => '×' + s.min_spend_multiplier }, { h: 'Status', f: (s) => esc({ open: 'Buka', closed: 'Tutup', cancelled: 'Batal' }[s.status]) },
      { h: '', f: (s) => (s.status === 'open' ? `<button class="link" type="button" data-close-session="${s.id}">Tutup</button>` : '') },
    ], 'Belum ada sesi mendatang.')}
    <details class="mt-2"><summary class="small"><b>+ Buka sesi (massal)</b></summary><div class="mt-2">${form([
      { n: 'from', l: 'Dari tanggal', t: 'date', req: true }, { n: 'to', l: 'Sampai tanggal', t: 'date', req: true, hint: 'Maksimal 120 hari' },
      { n: 'start', l: 'Jam buka', t: 'time', d: '22:00', req: true }, { n: 'hours', l: 'Durasi (jam)', t: 'number', d: 6, req: true },
      { n: 'multiplier', l: 'Pengali minimum spend', t: 'number', d: 1, attrs: 'step="0.05" min="0.5" max="5"' },
      ...[['1', 'Sen'], ['2', 'Sel'], ['3', 'Rab'], ['4', 'Kam'], ['5', 'Jum'], ['6', 'Sab'], ['7', 'Min']].map(([d, l]) => ({ n: 'wd' + d, l, t: 'checkbox', d: d === '5' || d === '6' })),
    ], {}, { submit: 'Buat sesi', attrs: 'data-sessions' })}</div></details>`;
  onSubmit($('[data-table]', el), async (v) => {
    v.code = v.code.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (v.deposit_amount > v.min_spend) throw new Error('Deposit tidak boleh lebih dari minimum spend.');
    const n = tables.length, x = 12 + (n % 7) * 12, y = 20 + Math.floor(n / 7) * 16;
    await q(sb.from('club_tables').insert({ ...v, club_id: club.id, x, y }));
    toast('Meja ditambahkan.'); clubInventory(el, club);
  });
  onSubmit($('[data-sessions]', el), async (v) => {
    const wd = [1, 2, 3, 4, 5, 6, 7].filter((d) => v['wd' + d]);
    if (!wd.length) throw new Error('Pilih minimal satu hari.');
    const n = await rpc('partner_create_sessions', { p_club_id: club.id, p_from: v.from, p_to: v.to, p_weekdays: wd, p_start: v.start, p_hours: v.hours, p_multiplier: v.multiplier || 1 });
    toast(`${n} sesi baru dibuat.`); clubInventory(el, club);
  });
  el.querySelectorAll('[data-toggle-table]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('club_tables').update({ is_active: b.dataset.active !== 'true' }).eq('id', b.dataset.toggleTable)); clubInventory(el, club); } catch (err) { toast(errMsg(err)); }
  }));
  el.querySelectorAll('[data-close-session]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('club_sessions').update({ status: 'closed' }).eq('id', b.dataset.closeSession)); toast('Sesi ditutup. Pesanan yang sudah ada tetap berlaku.'); clubInventory(el, club); } catch (err) { toast(errMsg(err)); }
  }));
}

// ---------- Acara: kategori tiket + kursi ----------
async function eventInventory(el, ev) {
  const cats = await q(sb.from('ticket_categories').select('*').eq('event_id', ev.id).order('sort'));
  el.innerHTML = `<h3 style="font-size:1.05rem">Kategori tiket</h3>
    <p class="small muted">Harga tiket yang kamu isi adalah harga yang dibayar tamu. Komisi VENOVIA 5% dari harga tiket terjual, dipotong saat settlement.</p>
    ${table(cats, [
      { h: 'Kategori', f: (c) => `<b>${esc(c.name)}</b>${c.is_seated ? '<br><span class="xs muted">kursi bernomor</span>' : ''}` },
      { h: 'Harga', f: (c) => money(c.price), cls: 'num' }, { h: 'Kuota', f: (c) => c.quantity_total, cls: 'num' }, { h: 'Terjual/ditahan', f: (c) => c.quantity_allocated, cls: 'num' },
      { h: 'Maks/pesanan', f: (c) => c.max_per_order, cls: 'num' },
      { h: '', f: (c) => (c.is_seated ? `<button class="link" type="button" data-seats="${c.id}">Buat kursi</button>` : '') },
    ], 'Belum ada kategori tiket.')}
    <details class="mt-2"><summary class="small"><b>+ Tambah kategori</b></summary><div class="mt-2">${form([
      { n: 'name', l: 'Nama kategori', req: true, hint: 'Mis. Festival, VIP, Tribun A' }, { n: 'price', l: 'Harga (Rp)', t: 'number', req: true },
      { n: 'quantity_total', l: 'Kuota', t: 'number', req: true, hint: 'Untuk kursi bernomor, kuota diisi otomatis saat kursi dibuat' },
      { n: 'max_per_order', l: 'Maks per pesanan', t: 'number', d: 6 }, { n: 'description', l: 'Keterangan', full: true },
      { n: 'is_seated', l: 'Kursi bernomor', t: 'checkbox' },
    ], {}, { submit: 'Tambah kategori', attrs: 'data-cat' })}</div></details>
    <div data-seatform></div>`;
  onSubmit($('[data-cat]', el), async (v) => {
    await q(sb.from('ticket_categories').insert({ ...v, event_id: ev.id, sort: (cats.length + 1) * 10 }));
    toast('Kategori ditambahkan.'); eventInventory(el, ev);
  });
  el.querySelectorAll('[data-seats]').forEach((b) => b.addEventListener('click', () => {
    const holder = $('[data-seatform]', el);
    holder.innerHTML = `<div class="card-panel mt-2"><b class="small">Buat kursi untuk ${esc(cats.find((c) => c.id === b.dataset.seats)?.name)}</b>
      <p class="xs muted">Baris diberi huruf A, B, C…; kursi bernomor 1, 2, 3… Hanya bisa sebelum ada pesanan.</p>${form([
      { n: 'section', l: 'Kode seksi', req: true, hint: 'Huruf/angka, maks 6 (mis. A1)' }, { n: 'rows', l: 'Jumlah baris', t: 'number', req: true, attrs: 'min="1" max="26"' },
      { n: 'per_row', l: 'Kursi per baris', t: 'number', req: true, attrs: 'min="1" max="80"' },
    ], {}, { submit: 'Buat kursi', attrs: 'data-gen' })}</div>`;
    onSubmit($('[data-gen]', holder), async (v) => {
      const n = await rpc('partner_generate_seats', { p_category_id: b.dataset.seats, p_section: v.section, p_rows: v.rows, p_seats_per_row: v.per_row });
      toast(`${n} kursi dibuat.`); eventInventory(el, ev);
    });
  }));
}
