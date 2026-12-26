// Konsol admin VENOVIA (mode live). Hak akses ditegakkan di database per peran staf
// (admin, finance, support, moderator); tab yang tidak sesuai peran disembunyikan hanya demi kenyamanan.
import { $, $$, esc, url } from '../core/util.js';
import { toast } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';
import { fmtDT, fmtD, money, badge, kpis, table, form, values, errMsg, BOOKING_STATUS, LISTING_STATUS, PARTNER_STATUS, PILLAR_LABEL } from '../core/dash.js';

const body = $('[data-admin-body]');
let be, sb, roles = [];
const rpc = (fn, args) => be.rpc(fn, args);
const q = async (p) => { const { data, error } = await p; if (error) throw error; return data; };
const has = (...r) => roles.includes('admin') || r.some((x) => roles.includes(x));
const failBox = (err) => `<div class="notice warn">${esc(errMsg(err))}</div>`;
const KIND_LABEL = { venue: 'Venue', club: 'Klub', event: 'Acara' };
const DETAIL = { venue: 'venue/detail.html?id=', club: 'meja/detail.html?id=', event: 'acara/detail.html?id=' };
const ROLE_LABEL = { admin: 'Admin', finance: 'Keuangan', support: 'Layanan pelanggan', moderator: 'Moderator' };
const REFUND = { requested: 'Diajukan', approved: 'Disetujui', rejected: 'Ditolak', processing: 'Diproses', completed: 'Selesai', failed: 'Gagal' };
const PAYOUT = { draft: 'Draf', approved: 'Disetujui', processing: 'Diproses', paid: 'Dibayar', failed: 'Gagal' };
const SUPPORT = { open: 'Terbuka', in_progress: 'Ditangani', waiting_customer: 'Menunggu pelanggan', resolved: 'Selesai', closed: 'Ditutup' };
const BASIS = { deposit: 'Deposit dibayar', ticket_total: 'Harga tiket terjual', booking_total: 'Nilai sewa', min_spend: 'Min. spend (tidak dipakai)' };
const ymd = (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const monthRange = () => { const n = new Date(); return [ymd(new Date(n.getFullYear(), n.getMonth(), 1)), ymd(n)]; };
const isoFrom = (d) => new Date(d + 'T00:00:00+07:00').toISOString();
const isoTo = (d) => new Date(d + 'T23:59:59+07:00').toISOString();

const TABS = [
  ['ringkasan', 'Ringkasan', () => true], ['mitra', 'Mitra & verifikasi', () => has('moderator', 'finance', 'support')],
  ['listing', 'Listing', () => has('moderator')], ['pesanan', 'Pesanan', () => true], ['pelanggan', 'Pelanggan', () => has('support')],
  ['keuangan', 'Pembayaran & refund', () => has('finance')], ['komisi', 'Komisi', () => has('finance')], ['settlement', 'Settlement', () => has('finance')],
  ['bantuan', 'Bantuan', () => true], ['ulasan', 'Ulasan', () => has('moderator')], ['konten', 'Konten beranda', () => has()], ['audit', 'Log audit', () => has()],
];

// Formulir aksi kecil di dalam sel/tabel: tombol → isian alasan → kirim
function inlineReason(cell, label, onSubmit, { placeholder = 'Alasan / catatan', min = 3 } = {}) {
  const prev = cell.innerHTML;
  cell.innerHTML = `<form class="stack" style="gap:6px"><input class="input" name="r" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">
    <div class="btn-row" style="gap:6px"><button class="btn btn-primary btn-sm" type="submit">${esc(label)}</button><button class="btn btn-ghost btn-sm" type="button" data-x>Batal</button></div></form>`;
  $('[data-x]', cell).onclick = () => { cell.innerHTML = prev; };
  $('form', cell).onsubmit = async (e) => {
    e.preventDefault();
    const r = e.target.r.value.trim();
    if (r.length < min) return toast(`Isi minimal ${min} huruf.`);
    e.target.querySelector('button').disabled = true;
    try { await onSubmit(r); } catch (err) { toast(errMsg(err)); e.target.querySelector('button').disabled = false; }
  };
}

if (!CONFIG.live) {
  body.innerHTML = `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><h1 style="font-size:1.3rem">Konsol admin hanya ada di lingkungan uji (staging)</h1><p class="small">Situs ini versi demo tanpa data sungguhan.</p><a class="btn btn-primary btn-sm" href="${url('')}">Ke beranda</a></div>`;
} else start();

async function start() {
  be = await import('../core/backend.js');
  await be.requireUser();
  sb = await be.getClient();
  try { roles = await rpc('my_staff_roles'); } catch (err) { body.innerHTML = failBox(err); return; }
  if (!roles.length) {
    body.innerHTML = `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><h1 style="font-size:1.3rem">Khusus tim VENOVIA</h1><p class="small">Akun ini tidak punya peran staf. Peran diberikan oleh admin.</p></div>`;
    return;
  }
  const tabs = TABS.filter(([, , ok]) => ok());
  body.innerHTML = `<div class="dash-head"><div><h1 style="font-size:clamp(1.8rem,4vw,2.4rem)">Konsol admin</h1>
      <p class="small muted">Peran kamu: ${roles.map((r) => esc(ROLE_LABEL[r] || r)).join(', ')} · lingkungan ${esc(CONFIG.envLabel || 'uji')}</p></div><a class="btn btn-ghost btn-sm" href="operasi.html">AI Operations (WhatsApp)</a></div>
    <div class="acct-tabs mt-2" role="tablist">${tabs.map(([id, l]) => `<button class="chip" type="button" role="tab" data-tab="${id}" aria-selected="false" aria-pressed="false">${l}</button>`).join('')}</div>
    ${tabs.map(([id]) => `<section class="mt-3" data-panel="${id}" role="tabpanel" hidden></section>`).join('')}`;
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  const show = (id) => {
    if (!tabs.some(([t]) => t === id)) id = 'ringkasan';
    $$('[data-tab]').forEach((b) => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on); });
    $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
    history.replaceState(null, '', '#' + id);
    load(id);
  };
  show(location.hash.slice(1));
}
async function load(id) {
  const el = $(`[data-panel="${id}"]`);
  el.innerHTML = '<p class="muted small">Memuat…</p>';
  try { await PANELS[id](el); } catch (err) { el.innerHTML = failBox(err); }
}
const reload = (id) => load(id);

const PANELS = {
  async ringkasan(el) {
    const d = await rpc('admin_overview');
    const ps = d.partners || {};
    el.innerHTML = kpis([
      [d.listings_pending, 'Listing menunggu tinjauan'], [ps.submitted || 0, 'Mitra menunggu verifikasi'], [d.refunds_open, 'Refund terbuka'],
      [d.support_open, 'Tiket bantuan terbuka'], [d.payouts_open, 'Settlement belum selesai'], [d.payment_events_unprocessed, 'Event pembayaran macet (>10 mnt)'],
    ]) + `<h2 class="mt-3" style="font-size:1.1rem">Bulan ini</h2>` + kpis([
      [money(d.month_gmv), 'Transaksi lunas (GMV, setelah refund)'], [d.month_bookings, 'Pesanan terkonfirmasi'],
      [money(d.month_commission_earned), 'Komisi berlaku'], [money(d.month_commission_pending), 'Komisi menunggu check-in'],
      [d.customers, 'Akun pelanggan (total)'], [d.listings_published, 'Listing tayang (non-demo)'],
    ]) + `<p class="xs muted mt-2">Angka dihitung langsung dari database. Data demo (is_demo) tidak dihitung sebagai listing nyata.</p>`;
  },

  async mitra(el) {
    el.innerHTML = `<form class="row" data-f style="gap:8px;flex-wrap:wrap"><select class="input" name="status" style="width:auto" aria-label="Status"><option value="">Semua status</option>${Object.entries(PARTNER_STATUS).map(([k, [, l]]) => `<option value="${k}"${k === 'submitted' ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <input class="input" name="q" placeholder="Cari nama mitra" style="width:auto;flex:1;min-width:160px" aria-label="Cari"><button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-list></div><div class="mt-3" data-detail></div>`;
    const list = $('[data-list]', el), detail = $('[data-detail]', el);
    const run = async () => {
      const v = values($('[data-f]', el));
      const r = await rpc('admin_partners', { p_status: v.status, p_q: v.q, p_limit: 100, p_offset: 0 });
      list.innerHTML = `<p class="xs muted">${r.total} mitra</p>` + table(r.items, [
        { h: 'Mitra', f: (p) => `<b>${esc(p.display_name)}</b><br><span class="xs muted">${esc(p.legal_name || '–')} · ${esc(p.type)}</span>` },
        { h: 'Kontak', f: (p) => `${esc(p.email || '–')}<br><span class="xs muted">${esc(p.phone || '')}</span>` },
        { h: 'Dokumen', f: (p) => `${p.docs}${p.docs_pending ? ` <span class="badge warn">${p.docs_pending} baru</span>` : ''}` },
        { h: 'Listing / pesanan', f: (p) => `${p.listings} / ${p.bookings}`, cls: 'num' },
        { h: 'Status', f: (p) => badge(PARTNER_STATUS, p.status) + (p.status_note ? `<br><span class="xs muted">${esc(p.status_note)}</span>` : '') },
        { h: '', f: (p) => `<button class="btn btn-primary btn-sm" type="button" data-open="${p.id}">Periksa</button>` },
      ], 'Tidak ada mitra dengan filter ini.');
      list.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openPartner(r.items.find((p) => p.id === b.dataset.open))));
    };
    async function openPartner(p) {
      const docs = has('moderator') ? await q(sb.from('partner_documents').select('id, doc_type, storage_path, status, review_note, created_at').eq('partner_id', p.id).order('created_at', { ascending: false })) : [];
      detail.innerHTML = `<div class="card-panel"><div class="row" style="justify-content:space-between"><h2 style="font-size:1.15rem">${esc(p.display_name)}</h2>${badge(PARTNER_STATUS, p.status)}</div>
        <p class="small mt-1">Badan usaha: <b>${esc(p.legal_name || '–')}</b> · NPWP: ${esc(p.tax_id || '–')} · Bank: ${esc(p.bank_name || '–')} a.n. ${esc(p.bank_account_name || '–')} (••••${esc(p.bank_account_last4 || '????')})<br>
        Diajukan: ${fmtDT(p.submitted_at)} · Terverifikasi: ${fmtDT(p.verified_at)}</p>
        ${has('moderator') ? `<h3 class="mt-2" style="font-size:1rem">Dokumen</h3>${table(docs, [
          { h: 'Jenis', f: (d) => esc(d.doc_type) }, { h: 'Diunggah', f: (d) => fmtDT(d.created_at) },
          { h: 'Status', f: (d) => esc({ pending: 'Menunggu', accepted: 'Diterima', rejected: 'Ditolak' }[d.status]) + (d.review_note ? `<br><span class="xs muted">${esc(d.review_note)}</span>` : '') },
          { h: '', f: (d) => `<div class="btn-row" style="gap:6px"><button class="link" type="button" data-doc="${esc(d.storage_path)}">Buka</button>${d.status === 'pending' ? `<button class="link" type="button" data-docok="${d.id}">Terima</button><button class="link" type="button" data-docno="${d.id}">Tolak</button>` : ''}</div>` },
        ], 'Belum ada dokumen.')}` : ''}
        <div class="btn-row mt-2" data-acts>
          ${has('moderator') && ['submitted', 'verified', 'suspended'].includes(p.status) && p.status !== 'verified' ? `<button class="btn btn-primary" type="button" data-approve>Verifikasi mitra</button>` : ''}
          ${has('moderator') && p.status === 'submitted' ? `<button class="btn btn-ghost" type="button" data-reject>Minta perbaikan</button>` : ''}
          ${has() && p.status === 'verified' ? `<button class="btn btn-ghost" type="button" data-suspend>Tangguhkan</button>` : ''}
          ${has() && p.status === 'suspended' ? `<button class="btn btn-ghost" type="button" data-unsuspend>Aktifkan lagi</button>` : ''}
        </div></div>`;
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const acts = $('[data-acts]', detail);
      const done = (msg) => { toast(msg); run(); detail.innerHTML = ''; };
      detail.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', async () => {
        const { data, error } = await sb.storage.from('partner-docs').createSignedUrl(b.dataset.doc, 120);
        if (error) return toast(errMsg(error));
        window.open(data.signedUrl, '_blank', 'noopener');
      }));
      detail.querySelectorAll('[data-docok]').forEach((b) => b.addEventListener('click', async () => {
        try { await q(sb.from('partner_documents').update({ status: 'accepted', reviewed_at: new Date().toISOString(), reviewed_by: (await be.getUser()).id }).eq('id', b.dataset.docok)); toast('Dokumen diterima.'); openPartner(p); } catch (err) { toast(errMsg(err)); }
      }));
      detail.querySelectorAll('[data-docno]').forEach((b) => b.addEventListener('click', () => inlineReason(b.closest('td'), 'Tolak dokumen', async (r) => {
        await q(sb.from('partner_documents').update({ status: 'rejected', review_note: r, reviewed_at: new Date().toISOString(), reviewed_by: (await be.getUser()).id }).eq('id', b.dataset.docno));
        toast('Dokumen ditolak.'); openPartner(p);
      })));
      $('[data-approve]', detail)?.addEventListener('click', async (e) => { e.target.disabled = true; try { await rpc('admin_review_partner', { p_partner_id: p.id, p_approve: true, p_note: null }); done('Mitra terverifikasi. Pemilik diberi notifikasi.'); } catch (err) { e.target.disabled = false; toast(errMsg(err)); } });
      $('[data-reject]', detail)?.addEventListener('click', () => inlineReason(acts, 'Kirim permintaan perbaikan', async (r) => { await rpc('admin_review_partner', { p_partner_id: p.id, p_approve: false, p_note: r }); done('Dikirim ke mitra.'); }, { placeholder: 'Apa yang perlu diperbaiki' }));
      $('[data-suspend]', detail)?.addEventListener('click', () => inlineReason(acts, 'Tangguhkan mitra', async (r) => { await rpc('admin_suspend_partner', { p_partner_id: p.id, p_suspend: true, p_note: r }); done('Mitra ditangguhkan. Listing tayangnya diturunkan ke tinjauan.'); }));
      $('[data-unsuspend]', detail)?.addEventListener('click', () => inlineReason(acts, 'Aktifkan', async (r) => { await rpc('admin_suspend_partner', { p_partner_id: p.id, p_suspend: false, p_note: r }); done('Mitra aktif lagi. Listing perlu ditinjau ulang.'); }));
    }
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); run().catch((err) => { list.innerHTML = failBox(err); }); });
    await run();
  },

  async listing(el) {
    el.innerHTML = `<form class="row" data-f style="gap:8px;flex-wrap:wrap">
      <select class="input" name="status" style="width:auto" aria-label="Status"><option value="">Semua status</option>${Object.entries(LISTING_STATUS).map(([k, [, l]]) => `<option value="${k}"${k === 'pending_review' ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <select class="input" name="kind" style="width:auto" aria-label="Jenis"><option value="">Semua jenis</option>${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <input class="input" name="q" placeholder="Cari nama listing / mitra" style="width:auto;flex:1;min-width:160px" aria-label="Cari"><button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-list></div>`;
    const list = $('[data-list]', el);
    const run = async () => {
      const v = values($('[data-f]', el));
      const rows = await rpc('admin_listings', { p_status: v.status, p_kind: v.kind, p_q: v.q, p_limit: 100, p_offset: 0 });
      list.innerHTML = table(rows, [
        { h: 'Listing', f: (l) => `<b>${esc(l.name)}</b>${l.is_demo ? ' <span class="badge">demo</span>' : ''}${l.is_featured ? ' <span class="badge ok">sorotan</span>' : ''}<br><span class="xs muted">${KIND_LABEL[l.kind]} · ${esc(l.city_id)}</span>` },
        { h: 'Mitra', f: (l) => `${esc(l.partner)}<br>${badge(PARTNER_STATUS, l.partner_status)}` },
        { h: 'Status', f: (l) => badge(LISTING_STATUS, l.status) + (l.moderation_note ? `<br><span class="xs muted">${esc(l.moderation_note)}</span>` : '') },
        { h: 'Diubah', f: (l) => fmtDT(l.updated_at) },
        { h: 'Aksi', f: (l) => `<div class="btn-row" style="gap:6px"><a class="btn btn-ghost btn-sm" href="${url(DETAIL[l.kind] + encodeURIComponent(l.slug))}" target="_blank" rel="noopener">Pratinjau</a>
            ${l.status !== 'published' ? `<button class="btn btn-primary btn-sm" type="button" data-pub="${l.kind}:${l.id}">Tayangkan</button>` : ''}
            ${['pending_review', 'published'].includes(l.status) ? `<button class="btn btn-ghost btn-sm" type="button" data-rej="${l.kind}:${l.id}">${l.status === 'published' ? 'Turunkan' : 'Tolak'}</button>` : ''}
            ${has() && l.status === 'published' ? `<button class="btn btn-ghost btn-sm" type="button" data-feat="${l.kind}:${l.id}:${!l.is_featured}">${l.is_featured ? 'Lepas sorotan' : 'Sorot di beranda'}</button>` : ''}</div>` },
      ], 'Tidak ada listing dengan filter ini.');
      list.querySelectorAll('[data-pub]').forEach((b) => b.addEventListener('click', async () => {
        const [k, id] = b.dataset.pub.split(':'); b.disabled = true;
        try { await rpc('admin_set_listing_status', { p_kind: k, p_id: id, p_status: 'published', p_note: null }); toast('Listing tayang. Mitra diberi notifikasi.'); run(); }
        catch (err) { b.disabled = false; toast(/PARTNER_NOT_VERIFIED/.test(err.message) ? 'Mitra belum terverifikasi. Verifikasi mitra dulu.' : errMsg(err)); }
      }));
      list.querySelectorAll('[data-rej]').forEach((b) => b.addEventListener('click', () => {
        const [k, id] = b.dataset.rej.split(':');
        inlineReason(b.closest('td'), 'Kirim ke mitra', async (r) => { await rpc('admin_set_listing_status', { p_kind: k, p_id: id, p_status: 'rejected', p_note: r }); toast('Dikembalikan ke mitra dengan catatan.'); run(); }, { placeholder: 'Apa yang perlu diperbaiki' });
      }));
      list.querySelectorAll('[data-feat]').forEach((b) => b.addEventListener('click', async () => {
        const [k, id, f] = b.dataset.feat.split(':');
        try { await rpc('admin_feature_listing', { p_kind: k, p_id: id, p_featured: f === 'true' }); run(); } catch (err) { toast(errMsg(err)); }
      }));
    };
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); run().catch((err) => { list.innerHTML = failBox(err); }); });
    await run();
  },

  async pesanan(el) {
    const [from, to] = monthRange();
    el.innerHTML = `<form class="row" data-f style="gap:8px;flex-wrap:wrap;align-items:flex-end">
      <select class="input" name="status" style="width:auto" aria-label="Status"><option value="">Semua status</option>${Object.entries(BOOKING_STATUS).map(([k, [, l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <select class="input" name="pillar" style="width:auto" aria-label="Jenis"><option value="">Semua jenis</option>${Object.entries(PILLAR_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <input class="input" type="date" name="from" value="${from}" style="width:auto" aria-label="Dari"><input class="input" type="date" name="to" value="${to}" style="width:auto" aria-label="Sampai">
      <input class="input" name="q" placeholder="Kode / nama tamu" style="width:auto;flex:1;min-width:140px" aria-label="Cari"><button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-list></div>`;
    const list = $('[data-list]', el);
    const run = async () => {
      const v = values($('[data-f]', el));
      const r = await rpc('admin_bookings', { p_status: v.status, p_pillar: v.pillar, p_q: v.q, p_from: v.from ? isoFrom(v.from) : null, p_to: v.to ? isoTo(v.to) : null, p_limit: 200, p_offset: 0 });
      list.innerHTML = `<p class="xs muted">${r.total} pesanan</p>` + table(r.items, [
        { h: 'Kode', f: (b) => `<b>${esc(b.reference)}</b><br><span class="xs muted">${esc(PILLAR_LABEL[b.pillar])} · ${fmtDT(b.created_at)}</span>` },
        { h: 'Listing / mitra', f: (b) => `${esc(b.listing || '–')}<br><span class="xs muted">${esc(b.partner)}</span>` },
        { h: 'Tamu', f: (b) => `${esc(b.contact_name || '')}<br><span class="xs muted">${esc(b.contact_phone || '')}</span>` },
        { h: 'Jadwal', f: (b) => fmtDT(b.starts_at) },
        { h: 'Uang', f: (b) => `${money(b.amount_paid)} dibayar${b.amount_refunded ? `<br><span class="xs muted">refund ${money(b.amount_refunded)}</span>` : ''}<br><span class="xs muted">bayar: ${esc(b.payment_status || '–')}${b.payment_provider ? ' via ' + esc(b.payment_provider) : ''}</span>` },
        { h: 'Komisi', f: (b) => (b.commission != null ? `${money(b.commission)}<br><span class="xs muted">${esc(b.commission_status || '')}</span>` : '–') },
        { h: 'Status', f: (b) => badge(BOOKING_STATUS, b.status) },
        { h: '', f: (b) => (['pending', 'held', 'awaiting_payment', 'confirmed'].includes(b.status) && has('support') ? `<button class="link" type="button" data-cancel="${b.id}">Batalkan</button>` : '') },
      ], 'Tidak ada pesanan.');
      list.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => inlineReason(b.closest('td'), 'Batalkan pesanan', async (r) => {
        await rpc('cancel_booking', { p_booking_id: b.dataset.cancel, p_reason: r }); toast('Pesanan dibatalkan. Bila sudah dibayar, refund dibuat untuk diputuskan keuangan.'); run();
      })));
    };
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); run().catch((err) => { list.innerHTML = failBox(err); }); });
    await run();
  },

  async pelanggan(el) {
    el.innerHTML = `<form class="row" data-f style="gap:8px"><input class="input" name="q" placeholder="Cari email / nama / nomor" style="flex:1" aria-label="Cari"><button class="btn btn-ghost btn-sm" type="submit">Cari</button></form><div class="mt-2" data-list></div>`;
    const list = $('[data-list]', el);
    const run = async () => {
      const v = values($('[data-f]', el));
      const rows = await rpc('admin_customers', { p_q: v.q, p_limit: 100, p_offset: 0 });
      list.innerHTML = table(rows, [
        { h: 'Pengguna', f: (u) => `<b>${esc(u.full_name || '–')}</b><br><span class="xs muted">${esc(u.email)}${u.verified ? '' : ' · belum verifikasi email'}</span>` },
        { h: 'Telepon', f: (u) => esc(u.phone || '–') },
        { h: 'Daftar', f: (u) => fmtD(u.created_at) }, { h: 'Masuk terakhir', f: (u) => fmtDT(u.last_sign_in_at) },
        { h: 'Pesanan', f: (u) => u.bookings, cls: 'num' }, { h: 'Belanja', f: (u) => money(u.spent), cls: 'num' },
        { h: 'Peran staf', f: (u) => (u.staff_roles || []).map((r) => esc(ROLE_LABEL[r] || r)).join(', ') || '–' },
        { h: '', f: (u) => (has() ? `<select class="input" data-role="${u.id}" style="width:auto" aria-label="Ubah peran"><option value="">Peran…</option>${Object.entries(ROLE_LABEL).map(([k, l]) => `<option value="${(u.staff_roles || []).includes(k) ? '-' : '+'}${k}">${(u.staff_roles || []).includes(k) ? 'Cabut ' : 'Beri '}${l}</option>`).join('')}</select>` : '') },
      ], 'Tidak ada pengguna.');
      list.querySelectorAll('[data-role]').forEach((s) => s.addEventListener('change', async () => {
        if (!s.value) return;
        try { await rpc('admin_set_staff_role', { p_user_id: s.dataset.role, p_role: s.value.slice(1), p_grant: s.value[0] === '+' }); toast('Peran diperbarui (tercatat di log audit).'); run(); }
        catch (err) { toast(errMsg(err)); s.value = ''; }
      }));
    };
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); run().catch((err) => { list.innerHTML = failBox(err); }); });
    await run();
  },

  async keuangan(el) {
    const [from, to] = monthRange();
    el.innerHTML = `<form class="row" data-f style="gap:8px;align-items:flex-end;flex-wrap:wrap"><input class="input" type="date" name="from" value="${from}" style="width:auto" aria-label="Dari"><input class="input" type="date" name="to" value="${to}" style="width:auto" aria-label="Sampai"><button class="btn btn-ghost btn-sm" type="submit">Rekonsiliasi</button></form>
      <div class="mt-2" data-rec></div><h2 class="mt-3" style="font-size:1.1rem">Refund</h2><div data-ref></div>`;
    const rec = $('[data-rec]', el), ref = $('[data-ref]', el);
    const runRec = async () => {
      const v = values($('[data-f]', el));
      const r = await rpc('admin_reconciliation', { p_from: isoFrom(v.from), p_to: isoTo(v.to) });
      rec.innerHTML = kpis([[money(r.paid_total), `Pembayaran lunas (${r.paid_count})`], [money(r.refunded_total), 'Refund selesai'], [r.booking_mismatches.length, 'Selisih pesanan vs pembayaran'], [r.rejected_events.length, 'Event pembayaran ditolak']])
        + (r.booking_mismatches.length ? `<h3 class="mt-2" style="font-size:1rem">Selisih yang perlu dicek</h3>${table(r.booking_mismatches, [{ h: 'Kode', f: (x) => esc(x.reference) }, { h: 'Tercatat dibayar', f: (x) => money(x.amount_paid), cls: 'num' }, { h: 'Jumlah pembayaran', f: (x) => money(x.payments_sum), cls: 'num' }])}` : '')
        + (r.rejected_events.length ? `<h3 class="mt-2" style="font-size:1rem">Event pembayaran ditolak / mencurigakan</h3>${table(r.rejected_events, [{ h: 'Waktu', f: (x) => fmtDT(x.received_at) }, { h: 'Provider', f: (x) => esc(x.provider) }, { h: 'External ID', f: (x) => esc(x.external_id || '–') }, { h: 'Hasil', f: (x) => esc(x.result || 'tanda tangan tidak valid') }])}` : '');
    };
    const runRef = async () => {
      const rows = await q(sb.from('refunds').select('id, amount, reason, status, provider_ref, decision_note, created_at, bookings(reference, amount_paid, amount_refunded)').order('created_at', { ascending: false }).limit(100));
      ref.innerHTML = table(rows, [
        { h: 'Pesanan', f: (r) => `<b>${esc(r.bookings?.reference || '')}</b><br><span class="xs muted">${fmtDT(r.created_at)}</span>` },
        { h: 'Jumlah', f: (r) => money(r.amount), cls: 'num' }, { h: 'Alasan', f: (r) => esc(r.reason) },
        { h: 'Status', f: (r) => esc(REFUND[r.status] || r.status) + (r.decision_note ? `<br><span class="xs muted">${esc(r.decision_note)}</span>` : '') + (r.provider_ref ? `<br><span class="xs muted">ref ${esc(r.provider_ref)}</span>` : '') },
        { h: 'Aksi', f: (r) => (r.status === 'requested' ? `<div class="btn-row" style="gap:6px"><button class="btn btn-primary btn-sm" type="button" data-ok="${r.id}">Setujui</button><button class="btn btn-ghost btn-sm" type="button" data-no="${r.id}">Tolak</button></div>`
          : ['approved', 'failed'].includes(r.status) ? `<button class="btn btn-primary btn-sm" type="button" data-proc="${r.id}">Proses pengembalian</button>` : '') },
      ], 'Belum ada refund.');
      ref.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await rpc('admin_decide_refund', { p_refund_id: b.dataset.ok, p_approve: true, p_amount: null, p_note: null }); toast('Refund disetujui. Lanjutkan dengan "Proses pengembalian".'); runRef(); } catch (err) { b.disabled = false; toast(errMsg(err)); } }));
      ref.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => inlineReason(b.closest('td'), 'Tolak refund', async (n) => { await rpc('admin_decide_refund', { p_refund_id: b.dataset.no, p_approve: false, p_amount: null, p_note: n }); toast('Refund ditolak.'); runRef(); })));
      ref.querySelectorAll('[data-proc]').forEach((b) => b.addEventListener('click', () => inlineReason(b.closest('td'), 'Proses', async (manual) => {
        const { data, error } = await sb.functions.invoke('refunds-process', { body: { refund_id: b.dataset.proc, manual_transfer_ref: manual === 'otomatis' ? null : manual } });
        if (error) throw error;
        toast(data?.status === 'completed' ? 'Refund selesai.' : 'Refund dikirim ke penyedia pembayaran. Status diperbarui saat konfirmasi masuk.');
        runRef();
      }, { placeholder: 'Ketik "otomatis" (via gateway) atau no. bukti transfer manual', min: 4 })));
    };
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); runRec().catch((err) => { rec.innerHTML = failBox(err); }); });
    await Promise.all([runRec().catch((err) => { rec.innerHTML = failBox(err); }), runRef().catch((err) => { ref.innerHTML = failBox(err); })]);
  },

  async komisi(el) {
    const rules = await rpc('admin_commission_rules');
    const partners = (await rpc('admin_partners', { p_status: 'verified', p_q: null, p_limit: 200, p_offset: 0 })).items;
    const [from, to] = monthRange();
    el.innerHTML = `<div class="notice info">Tarif baru berlaku mulai tanggal yang dipilih (tidak bisa mundur). Transaksi lama tetap memakai tarif saat transaksi dibuat. Sesuai keputusan: tiket 5% dari harga tiket terjual, meja 10% dari deposit dibayar (bukan min. spend), sewa venue 5% maks Rp5 jt. <b>Jangan ubah tarif umum tanpa persetujuan pemilik bisnis.</b></div>
      <h2 class="mt-3" style="font-size:1.1rem">Aturan komisi</h2>
      ${table(rules, [
        { h: 'Pilar', f: (r) => esc(PILLAR_LABEL[r.pillar]) }, { h: 'Berlaku untuk', f: (r) => (r.partner ? esc(r.partner) : '<b>Semua mitra (umum)</b>') },
        { h: 'Tarif', f: (r) => `${(r.rate_bps / 100).toLocaleString('id-ID')}% dari ${esc(BASIS[r.basis] || r.basis)}${r.cap_amount ? `<br><span class="xs muted">maks ${money(r.cap_amount)}</span>` : ''}` },
        { h: 'Periode', f: (r) => `${fmtD(r.active_from)} – ${r.active_until ? fmtD(r.active_until) : 'sekarang'}${r.current ? ' <span class="badge ok">aktif</span>' : ''}` },
        { h: 'Catatan', f: (r) => esc(r.note || '') },
      ], 'Belum ada aturan.')}
      <details class="mt-2"><summary class="small"><b>+ Tetapkan tarif baru</b></summary><div class="mt-2">${form([
        { n: 'pillar', l: 'Pilar', t: 'select', o: Object.entries(PILLAR_LABEL) },
        { n: 'partner_id', l: 'Berlaku untuk', t: 'select', o: [['', 'Semua mitra (aturan umum)'], ...partners.map((p) => [p.id, p.display_name])] },
        { n: 'basis', l: 'Dasar perhitungan', t: 'select', o: [['ticket_total', BASIS.ticket_total], ['deposit', BASIS.deposit], ['booking_total', BASIS.booking_total]] },
        { n: 'rate', l: 'Tarif (%)', t: 'number', req: true, attrs: 'step="0.01" min="0" max="100"' }, { n: 'cap', l: 'Batas maksimum per transaksi (Rp, opsional)', t: 'number' },
        { n: 'from', l: 'Berlaku mulai', t: 'date', d: ymd(new Date()) }, { n: 'note', l: 'Catatan / dasar persetujuan', req: true, full: true },
      ], {}, { submit: 'Simpan tarif', attrs: 'data-rule' })}</div></details>
      <h2 class="mt-3" style="font-size:1.1rem">Laporan komisi</h2>
      <form class="row" data-rf style="gap:8px;flex-wrap:wrap"><input class="input" type="date" name="from" value="${from}" style="width:auto" aria-label="Dari"><input class="input" type="date" name="to" value="${to}" style="width:auto" aria-label="Sampai"><button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-rep></div>
      <h2 class="mt-3" style="font-size:1.1rem">Sesuaikan komisi satu transaksi</h2>
      <p class="small muted">Untuk kesepakatan khusus per transaksi. Tercatat permanen di riwayat. Tidak bisa setelah masuk settlement.</p>
      ${form([{ n: 'ref', l: 'Kode pesanan', req: true }, { n: 'rate', l: 'Tarif baru (%)', t: 'number', req: true, attrs: 'step="0.01" min="0" max="100"' }, { n: 'cap', l: 'Batas maks (Rp, opsional)', t: 'number' }, { n: 'reason', l: 'Alasan', req: true, full: true }], {}, { submit: 'Sesuaikan', attrs: 'data-ovr' })}`;
    const bind = (sel, fn) => $(sel, el).addEventListener('submit', async (e) => { e.preventDefault(); const btn = $('button[type=submit]', e.target); btn.disabled = true; try { await fn(values(e.target)); } catch (err) { toast(errMsg(err)); } finally { btn.disabled = false; } });
    bind('[data-rule]', async (v) => {
      if (v.rate == null || !v.note) throw new Error('Isi tarif dan catatan persetujuan.');
      await rpc('admin_set_commission_rule', { p_pillar: v.pillar, p_partner_id: v.partner_id, p_basis: v.basis, p_rate_bps: Math.round(v.rate * 100), p_cap_amount: v.cap || null, p_active_from: v.from ? isoFrom(v.from) : null, p_note: v.note });
      toast('Tarif disimpan. Berlaku untuk transaksi baru.'); reload('komisi');
    });
    bind('[data-ovr]', async (v) => {
      const r = await rpc('admin_bookings', { p_status: null, p_pillar: null, p_q: v.ref, p_from: null, p_to: null, p_limit: 2, p_offset: 0 });
      const b = r.items.find((x) => x.reference.toUpperCase() === String(v.ref).toUpperCase());
      if (!b) throw new Error('Kode pesanan tidak ditemukan.');
      await rpc('admin_override_commission', { p_booking_id: b.id, p_rate_bps: Math.round(v.rate * 100), p_cap_amount: v.cap || null, p_reason: v.reason });
      toast('Komisi transaksi disesuaikan.');
    });
    const runRep = async () => {
      const v = values($('[data-rf]', el));
      const rows = await rpc('commission_report', { p_from: isoFrom(v.from), p_to: isoTo(v.to), p_partner_id: null });
      $('[data-rep]', el).innerHTML = table(rows, [
        { h: 'Pilar', f: (r) => esc(PILLAR_LABEL[r.pillar]) }, { h: 'Pesanan', f: (r) => r.bookings, cls: 'num' }, { h: 'Dasar', f: (r) => money(r.base_total), cls: 'num' },
        { h: 'Berlaku', f: (r) => money(r.earned), cls: 'num' }, { h: 'Menunggu', f: (r) => money(r.pending), cls: 'num' }, { h: 'Batal', f: (r) => money(r.voided), cls: 'num' }, { h: 'Sudah settlement', f: (r) => r.settled, cls: 'num' },
      ], 'Belum ada komisi di periode ini.');
    };
    $('[data-rf]', el).addEventListener('submit', (e) => { e.preventDefault(); runRep().catch((err) => toast(errMsg(err))); });
    await runRep();
  },

  async settlement(el) {
    const [from, to] = monthRange();
    const rows = await q(sb.from('payouts').select('id, period_start, period_end, gross_amount, commission_amount, refund_amount, net_amount, status, provider_ref, paid_at, partners(display_name, bank_name, bank_account_name, bank_account_last4)').order('created_at', { ascending: false }).limit(200));
    el.innerHTML = `<form class="row" data-gen style="gap:8px;align-items:flex-end;flex-wrap:wrap"><div class="field"><label for="g-from">Periode dari</label><input class="input" id="g-from" type="date" name="from" value="${from}"></div><div class="field"><label for="g-to">sampai</label><input class="input" id="g-to" type="date" name="to" value="${to}"></div><button class="btn btn-primary btn-sm" type="submit">Buat draf settlement</button></form>
      <p class="xs muted mt-1">Hanya pesanan yang sudah terlaksana (check-in/selesai) dan belum pernah disettle yang masuk. Maks 62 hari.</p>
      <div class="mt-2">${table(rows, [
        { h: 'Mitra', f: (p) => `<b>${esc(p.partners?.display_name || '')}</b><br><span class="xs muted">${esc(p.partners?.bank_name || '–')} a.n. ${esc(p.partners?.bank_account_name || '–')} ••••${esc(p.partners?.bank_account_last4 || '????')}</span>` },
        { h: 'Periode', f: (p) => `${fmtD(p.period_start)} – ${fmtD(p.period_end)}` },
        { h: 'Kotor', f: (p) => money(p.gross_amount), cls: 'num' }, { h: 'Komisi', f: (p) => money(p.commission_amount), cls: 'num' }, { h: 'Refund', f: (p) => money(p.refund_amount), cls: 'num' }, { h: 'Bersih', f: (p) => `<b>${money(p.net_amount)}</b>`, cls: 'num' },
        { h: 'Status', f: (p) => esc(PAYOUT[p.status]) + (p.provider_ref ? `<br><span class="xs muted">ref ${esc(p.provider_ref)}</span>` : '') + (p.paid_at ? `<br><span class="xs muted">${fmtDT(p.paid_at)}</span>` : '') },
        { h: 'Aksi', f: (p) => ({ draft: [['approved', 'Setujui']], approved: [['processing', 'Mulai transfer'], ['paid', 'Tandai dibayar']], processing: [['paid', 'Tandai dibayar'], ['failed', 'Gagal']], failed: [['processing', 'Coba lagi']] }[p.status] || [])
          .map(([s, l]) => `<button class="btn btn-ghost btn-sm" type="button" data-to="${p.id}:${s}">${l}</button>`).join(' ') },
      ], 'Belum ada settlement.')}</div>`;
    $('[data-gen]', el).addEventListener('submit', async (e) => {
      e.preventDefault(); const v = values(e.target);
      try { const n = await rpc('admin_generate_payouts', { p_start: v.from, p_end: v.to }); toast(n ? `${n} draf settlement dibuat.` : 'Tidak ada transaksi baru untuk disettle.'); reload('settlement'); } catch (err) { toast(errMsg(err)); }
    });
    el.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => {
      const [id, s] = b.dataset.to.split(':');
      const go = async (ref) => { await rpc('admin_update_payout', { p_payout_id: id, p_status: s, p_provider_ref: ref }); toast('Status settlement diperbarui.'); reload('settlement'); };
      if (s === 'paid') inlineReason(b.closest('td'), 'Simpan', go, { placeholder: 'No. bukti transfer', min: 3 });
      else go(null).catch((err) => toast(errMsg(err)));
    }));
  },

  async bantuan(el) {
    const rows = await rpc('admin_support_requests', { p_status: null, p_limit: 100 });
    el.innerHTML = rows.length ? `<div class="stack" style="gap:10px">${rows.map((r) => `<div class="card-panel" data-req="${r.id}">
        <div class="row" style="justify-content:space-between;gap:8px"><b>${esc(r.subject)}</b><span class="badge ${['open', 'in_progress'].includes(r.status) ? 'warn' : ''}">${esc(SUPPORT[r.status])}</span></div>
        <p class="xs muted">${esc(r.email)} · ${esc(r.category)}${r.reference ? ' · ' + esc(r.reference) : ''} · ${fmtDT(r.created_at)}</p>
        <div class="stack mt-1" style="gap:6px">${(r.messages || []).map((m) => `<div class="small" style="padding:8px 10px;border-radius:10px;background:${m.is_staff ? 'rgba(37,99,235,.12)' : 'var(--bg-soft)'}"><b>${m.is_staff ? 'Tim VENOVIA' : 'Pelanggan'}</b> · <span class="xs muted">${fmtDT(m.created_at)}</span><br>${esc(m.body)}</div>`).join('') || '<span class="xs muted">Belum ada pesan.</span>'}</div>
        <form class="row mt-2" data-reply style="gap:8px;flex-wrap:wrap"><input class="input" name="body" placeholder="Balas pelanggan" style="flex:1;min-width:200px" aria-label="Balasan">
          <select class="input" name="status" style="width:auto" aria-label="Status">${Object.entries(SUPPORT).map(([k, l]) => `<option value="${k}"${k === (r.status === 'open' ? 'waiting_customer' : r.status) ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <button class="btn btn-primary btn-sm" type="submit">Kirim</button></form></div>`).join('')}</div>` : '<p class="small muted">Belum ada tiket bantuan.</p>';
    el.querySelectorAll('[data-reply]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault(); const id = f.closest('[data-req]').dataset.req; const v = values(f);
      try {
        const uid = (await be.getUser()).id;
        if (v.body) await q(sb.from('support_messages').insert({ request_id: id, author_id: uid, is_staff: true, body: v.body }));
        await q(sb.from('support_requests').update({ status: v.status, assigned_to: uid }).eq('id', id));
        toast('Tersimpan.'); reload('bantuan');
      } catch (err) { toast(errMsg(err)); }
    }));
  },

  async ulasan(el) {
    const rows = await rpc('admin_reviews', { p_status: null, p_limit: 100 });
    el.innerHTML = table(rows, [
      { h: 'Listing', f: (r) => esc(r.listing || '–') }, { h: 'Nilai', f: (r) => '★'.repeat(r.rating) },
      { h: 'Ulasan', f: (r) => `<b>${esc(r.title || '')}</b><br><span class="small">${esc(r.body || '')}</span><br><span class="xs muted">${esc(r.author || 'Tamu')} · ${fmtD(r.created_at)}</span>` },
      { h: 'Status', f: (r) => esc({ published: 'Tayang', hidden: 'Disembunyikan', flagged: 'Dilaporkan' }[r.status]) },
      { h: '', f: (r) => (r.status === 'hidden' ? `<button class="link" type="button" data-rv="${r.id}:published">Tayangkan</button>` : `<button class="link" type="button" data-rv="${r.id}:hidden">Sembunyikan</button>`) },
    ], 'Belum ada ulasan. Ulasan hanya bisa ditulis tamu yang pesanannya selesai.');
    el.querySelectorAll('[data-rv]').forEach((b) => b.addEventListener('click', async () => {
      const [id, s] = b.dataset.rv.split(':');
      try { await rpc('admin_moderate_review', { p_review_id: id, p_status: s, p_note: null }); reload('ulasan'); } catch (err) { toast(errMsg(err)); }
    }));
  },

  async konten(el) {
    const rows = await q(sb.from('site_content').select('key, value, updated_at').order('key'));
    el.innerHTML = `<p class="small muted">Isi beranda yang bisa diubah tanpa rilis kode (mis. judul hero, pengumuman). Format JSON. Setiap perubahan tercatat di log audit.</p>
      ${table(rows, [{ h: 'Kunci', f: (r) => `<code>${esc(r.key)}</code>` }, { h: 'Isi', f: (r) => `<code class="xs">${esc(JSON.stringify(r.value)).slice(0, 160)}</code>` }, { h: 'Diubah', f: (r) => fmtDT(r.updated_at) }, { h: '', f: (r) => `<button class="link" type="button" data-edit="${esc(r.key)}">Ubah</button>` }], 'Belum ada konten.')}
      <div class="card-panel mt-2">${form([{ n: 'key', l: 'Kunci', req: true, hint: 'huruf kecil, angka, titik, mis. home.announcement' }, { n: 'value', l: 'Isi (JSON)', t: 'textarea', rows: 5, full: true, req: true, d: '{"text": ""}' }], {}, { submit: 'Simpan konten', attrs: 'data-content' })}</div>`;
    const f = $('[data-content]', el);
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { const r = rows.find((x) => x.key === b.dataset.edit); f.key.value = r.key; f.value.value = JSON.stringify(r.value, null, 2); f.scrollIntoView({ behavior: 'smooth' }); }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const v = values(f);
      let parsed; try { parsed = JSON.parse(v.value); } catch { return toast('Isi bukan JSON yang valid.'); }
      if (!/^[a-z0-9_.-]+$/.test(v.key || '')) return toast('Kunci hanya huruf kecil, angka, titik, garis.');
      try { await q(sb.from('site_content').upsert({ key: v.key, value: parsed, updated_by: (await be.getUser()).id, updated_at: new Date().toISOString() })); toast('Konten disimpan.'); reload('konten'); } catch (err) { toast(errMsg(err)); }
    });
  },

  async audit(el) {
    el.innerHTML = `<form class="row" data-f style="gap:8px"><input class="input" name="entity" placeholder="Filter entitas (mis. partners, venues, commission_rules)" style="flex:1" aria-label="Entitas"><button class="btn btn-ghost btn-sm" type="submit">Tampilkan</button></form><div class="mt-2" data-list></div>`;
    const run = async () => {
      const v = values($('[data-f]', el));
      let qq = sb.from('audit_logs').select('id, actor_id, actor_role, action, entity, entity_id, data, created_at').order('id', { ascending: false }).limit(200);
      if (v.entity) qq = qq.eq('entity', v.entity);
      const rows = await q(qq);
      $('[data-list]', el).innerHTML = table(rows, [
        { h: 'Waktu', f: (r) => fmtDT(r.created_at) }, { h: 'Pelaku', f: (r) => `<span class="xs">${esc((r.actor_id || 'sistem').slice(0, 8))} · ${esc(r.actor_role || '')}</span>` },
        { h: 'Aksi', f: (r) => `<b>${esc(r.action)}</b><br><span class="xs muted">${esc(r.entity)} ${esc((r.entity_id || '').slice(0, 12))}</span>` },
        { h: 'Data', f: (r) => `<code class="xs">${esc(JSON.stringify(r.data || {})).slice(0, 220)}</code>` },
      ], 'Belum ada catatan.');
    };
    $('[data-f]', el).addEventListener('submit', (e) => { e.preventDefault(); run().catch((err) => toast(errMsg(err))); });
    await run();
  },
};
