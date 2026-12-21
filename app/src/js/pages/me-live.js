// Akun saya (mode live): hanya untuk pengguna yang sudah masuk. Semua data dibaca lewat RLS / fungsi milik sendiri.
import { $, $$, esc, url, rupiah, fmtDate, LOCALE } from '../core/util.js';
import { toast, validate, formData, observeReveal } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CITIES } from '../data/cities.js';
import { cityId } from '../core/api.js';
import * as be from '../core/backend.js';

const PILLAR = { venue_rental: ['venue', 'Sewa venue', 'venue/detail.html?id='], table_reservation: ['table', 'Reservasi meja', 'meja/detail.html?id='], event_ticket: ['ticket', 'Tiket acara', 'acara/detail.html?id='] };
const STATUS = {
  draft: ['', 'Draf'], pending: ['warn', 'Menunggu venue'], held: ['warn', 'Ditahan sementara'], awaiting_payment: ['warn', 'Menunggu pembayaran'],
  confirmed: ['ok', 'Terkonfirmasi'], cancelled: ['', 'Dibatalkan'], expired: ['', 'Kedaluwarsa'], completed: ['ok', 'Selesai'], refunded: ['', 'Dikembalikan'],
};
const CANCELLABLE = ['pending', 'held', 'awaiting_payment', 'confirmed'];
const TICKET = { valid: ['ok', 'Berlaku'], used: ['', 'Sudah dipakai'], void: ['', 'Tidak berlaku'] };
const REFUND = { requested: 'Diajukan', approved: 'Disetujui', rejected: 'Ditolak', processing: 'Diproses', completed: 'Selesai', failed: 'Gagal' };
const SUPPORT = { open: 'Terbuka', in_progress: 'Ditangani', waiting_customer: 'Menunggu balasanmu', resolved: 'Selesai', closed: 'Ditutup' };
const TABS = [['pesanan', 'Pesanan'], ['tiket', 'Tiket'], ['notif', 'Notifikasi'], ['favorit', 'Favorit'], ['refund', 'Refund'], ['bantuan', 'Bantuan'], ['profil', 'Profil & keamanan']];

const when = (ts) => new Date(ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const row = (icon, title, badge, sub, extra = '') => `<div class="card-panel acct-row">
  <span style="width:40px;height:40px;border-radius:12px;background:var(--bg-soft);display:grid;place-items:center;flex:none"><span style="width:20px;height:20px">${ICON[icon] || ICON.layers}</span></span>
  <div class="grow"><div class="row" style="justify-content:space-between;gap:8px"><b>${title}</b>${badge}</div>${sub}${extra}</div></div>`;
const badge = ([cls, label]) => `<span class="badge ${cls}">${esc(label)}</span>`;
const empty = (msg, cta = '') => `<div class="empty"><div style="width:44px;height:44px">${ICON.layers}</div><b>${esc(msg)}</b>${cta}</div>`;
const failed = (err) => `<div class="notice warn">${esc(err.friendly || be.friendlyError(err))} <button class="link" type="button" data-reload>Coba lagi</button></div>`;

export async function init() {
  await be.requireUser();
  const main = $('#main .container');
  main.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb" style="color:var(--muted)"><a href="../">Beranda</a><span>/</span><span>Akun saya</span></nav>
    <div class="row mt-2" style="justify-content:space-between"><h1 style="font-size:clamp(2rem,4vw,2.8rem)">Akun saya</h1>
      <div class="row" style="gap:8px"><a class="btn btn-ghost btn-sm" href="${url('mitra/dashboard.html')}">Dashboard mitra</a><button class="btn btn-ghost btn-sm" type="button" data-logout>Keluar</button></div></div>
    <p class="muted small" data-hello></p>
    <div class="notice info mt-2"><b>Lingkungan uji.</b> Pembayaran online belum aktif, jadi belum ada transaksi sungguhan di akun ini.</div>
    <div class="acct-tabs mt-3" role="tablist">${TABS.map(([id, l]) => `<button class="chip" type="button" role="tab" data-tab="${id}" aria-pressed="false" aria-selected="false">${l}</button>`).join('')}</div>
    ${TABS.map(([id]) => `<section class="acct-panel mt-3" data-panel="${id}" role="tabpanel" hidden aria-live="polite"></section>`).join('')}`;

  const loaded = new Set();
  const show = (id) => {
    if (!TABS.some(([t]) => t === id)) id = 'pesanan';
    $$('[data-tab]', main).forEach((b) => { const on = b.dataset.tab === id; b.setAttribute('aria-pressed', on); b.setAttribute('aria-selected', on); });
    $$('[data-panel]', main).forEach((p) => { p.hidden = p.dataset.panel !== id; });
    history.replaceState(null, '', '#' + id);
    if (!loaded.has(id)) { loaded.add(id); load(id); }
  };
  const panel = (id) => $(`[data-panel="${id}"]`, main);

  async function load(id) {
    const el = panel(id);
    el.innerHTML = '<p class="muted small">Memuat…</p>';
    try { await LOADERS[id](el); } catch (err) { el.innerHTML = failed(err); }
    observeReveal(el);
  }

  const LOADERS = {
    async pesanan(el) {
      const list = await be.rpc('my_bookings', { p_limit: 50, p_offset: 0 });
      el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((b) => {
        const [ic, label, link] = PILLAR[b.pillar] || ['layers', 'Pesanan', ''];
        const period = b.starts_at ? `${when(b.starts_at)}${b.ends_at && b.pillar === 'venue_rental' ? ' – ' + when(b.ends_at) : ''}` : '';
        const money = [b.subtotal && `Total ${rupiah(b.subtotal)}`, b.min_spend && `Min. spend ${rupiah(b.min_spend)}`, b.amount_paid && `Dibayar ${rupiah(b.amount_paid)}`, b.amount_refunded && `Dikembalikan ${rupiah(b.amount_refunded)}`].filter(Boolean).join(' · ');
        return row(ic, `${esc(b.title || label)}`, badge(STATUS[b.status] || ['', b.status]),
          `<div class="small muted">${esc(label)} · ${esc(period)}${b.guest_count ? ` · ${b.guest_count} tamu` : ''}</div>
           <div class="xs muted">Kode ${esc(b.reference)}${money ? ' · ' + esc(money) : ''}${b.valid_passes ? ` · ${b.valid_passes} tiket/pass berlaku` : ''}${b.status === 'held' || b.status === 'awaiting_payment' ? ` · batas ${esc(when(b.hold_expires_at))}` : ''}</div>`,
          `<div class="row mt-1" style="gap:8px"><a class="btn btn-primary btn-sm" href="${url('saya/pesanan.html?id=' + encodeURIComponent(b.id))}">${['held', 'awaiting_payment'].includes(b.status) ? 'Bayar / detail' : 'Detail'}</a>${b.slug ? `<a class="btn btn-ghost btn-sm" href="${url(link + encodeURIComponent(b.slug))}">Lihat tempat</a>` : ''}${CANCELLABLE.includes(b.status) ? `<button class="btn btn-ghost btn-sm" type="button" data-cancel="${esc(b.id)}" data-ref="${esc(b.reference)}">Batalkan</button>` : ''}</div>`);
      }).join('')}</div>` : empty('Belum ada pesanan', `<p class="small">Mulai dari mencari venue, meja, atau acara.</p><div class="row" style="justify-content:center"><a class="btn btn-primary btn-sm" href="${url('meja/')}">Pesan meja</a><a class="btn btn-ghost btn-sm" href="${url('acara/')}">Cari acara</a></div>`);
    },
    async tiket(el) {
      const list = await be.rpc('my_passes');
      el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((t) => row(t.kind === 'event_ticket' ? 'ticket' : t.kind === 'table_pass' ? 'table' : 'venue', esc(t.label), badge(TICKET[t.status] || ['', t.status]),
        `<div class="small muted">${esc(t.title || '')}${t.starts_at ? ' · ' + esc(when(t.starts_at)) : ''}</div><div class="xs muted">Kode ${esc(t.reference)}${t.used_at ? ` · dipakai ${esc(when(t.used_at))}` : ''}</div>`,
        `<div class="row mt-1"><a class="btn ${t.token ? 'btn-primary' : 'btn-ghost'} btn-sm" href="${url('saya/pesanan.html?id=' + encodeURIComponent(t.booking_id))}">${t.token ? 'Tampilkan QR' : 'Lihat pesanan'}</a></div>`)).join('')}</div>`
        : empty('Belum ada tiket', '<p class="small">Tiket dan pass meja muncul di sini setelah pesanan terkonfirmasi.</p>');
    },
    async notif(el) {
      const list = await be.myNotifications(50);
      const unread = list.filter((n) => !n.read_at).length;
      el.innerHTML = list.length ? `<div class="row" style="justify-content:space-between"><p class="small muted">${unread} belum dibaca</p>${unread ? '<button class="btn btn-ghost btn-sm" type="button" data-read-all>Tandai semua dibaca</button>' : ''}</div>
        <div class="stack mt-2" style="gap:10px">${list.map((n) => row('chat', esc(n.title), n.read_at ? '' : badge(['ok', 'Baru']), `<div class="small muted">${esc(n.body || '')}</div><div class="xs muted">${esc(when(n.created_at))}</div>`)).join('')}</div>`
        : empty('Belum ada notifikasi');
    },
    async favorit(el) {
      const list = await be.rpc('my_favorites');
      const path = { venue: 'venue/detail.html?id=', club: 'meja/detail.html?id=', event: 'acara/detail.html?id=' };
      const kind = { venue: 'Venue', club: 'Klub & lounge', event: 'Acara' };
      el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((f) => row(f.target_type === 'event' ? 'ticket' : f.target_type === 'club' ? 'table' : 'venue',
        `<a class="link" href="${url(path[f.target_type] + encodeURIComponent(f.slug))}">${esc(f.name)}</a>`, `<button class="btn btn-ghost btn-sm" type="button" data-unfav="${esc(f.target_type)}" data-slug="${esc(f.slug)}">Hapus</button>`,
        `<div class="small muted">${esc(kind[f.target_type] || '')}</div>`)).join('')}</div>`
        : empty('Belum ada favorit', '<p class="small">Ketuk ikon hati di kartu venue, klub, atau acara.</p>');
    },
    async refund(el) {
      const list = await be.myRefunds();
      el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((r) => row('wallet', rupiah(r.amount), badge(['', REFUND[r.status] || r.status]), `<div class="small muted">${esc(r.reason)}</div><div class="xs muted">${esc(when(r.created_at))}</div>`)).join('')}</div>`
        : empty('Belum ada refund', '<p class="small">Pengembalian dana otomatis tercatat di sini bila pesanan dibatalkan sesuai kebijakan.</p>');
    },
    async bantuan(el) {
      const list = await be.mySupport();
      el.innerHTML = `<form class="card-panel stack" data-support novalidate style="gap:12px">
          <h2 style="font-size:1.2rem">Kirim pertanyaan ke tim VENOVIA</h2>
          <div class="field"><label for="s-cat">Topik</label><select class="input" id="s-cat" name="category"><option value="booking">Pesanan</option><option value="payment">Pembayaran</option><option value="refund">Refund</option><option value="account">Akun</option><option value="other">Lainnya</option></select></div>
          <div class="field"><label for="s-sub">Judul</label><input class="input" id="s-sub" name="subject" maxlength="160" data-req="Isi judul"><span class="err"></span></div>
          <div class="field"><label for="s-body">Pesan</label><textarea class="input" id="s-body" name="body" rows="4" maxlength="4000" data-req="Tulis pesanmu"></textarea><span class="err"></span></div>
          <button class="btn btn-primary" type="submit" style="justify-self:start">Kirim</button></form>
        <h2 class="mt-3" style="font-size:1.2rem">Riwayat</h2>
        <div class="stack mt-2" style="gap:10px">${list.length ? list.map((s) => row('chat', esc(s.subject), badge(['', SUPPORT[s.status] || s.status]), `<div class="xs muted">${esc(when(s.created_at))}</div>`)).join('') : '<p class="muted small">Belum ada pertanyaan.</p>'}</div>`;
    },
    async profil(el) {
      const p = await be.getProfile();
      el.innerHTML = `<form class="card-panel stack" data-profile novalidate style="gap:12px">
          <h2 style="font-size:1.2rem">Profil</h2>
          <div class="field"><label>Email</label><input class="input" value="${esc(p.email)}" disabled></div>
          <div class="field"><label for="p-name">Nama lengkap</label><input class="input" id="p-name" name="full_name" maxlength="120" value="${esc(p.full_name || '')}" data-req="Isi nama"><span class="err"></span></div>
          <div class="field"><label for="p-phone">Nomor WhatsApp</label><input class="input" id="p-phone" name="phone" inputmode="tel" placeholder="0812…" value="${esc(p.phone || '')}"><span class="err"></span></div>
          <div class="field"><label for="p-city">Kota</label><select class="input" id="p-city" name="city_id"><option value="">Pilih kota</option>${CITIES.map((c) => `<option value="${esc(cityId(c.id))}"${cityId(c.id) === p.city_id ? ' selected' : ''}>${esc(c.id)}</option>`).join('')}</select></div>
          <label class="check"><input type="checkbox" name="marketing_opt_in"${p.marketing_opt_in ? ' checked' : ''}><span>Kirimi saya info acara dan promo.</span></label>
          ${'whatsapp_opt_in' in p ? `<label class="check"><input type="checkbox" name="whatsapp_opt_in"${p.whatsapp_opt_in ? ' checked' : ''}><span>Kirim konfirmasi pesanan penting juga lewat WhatsApp.</span></label>` : ''}
          <button class="btn btn-primary" type="submit" style="justify-self:start">Simpan profil</button></form>
        <form class="card-panel stack mt-3" data-password novalidate style="gap:12px">
          <h2 style="font-size:1.2rem">Ganti kata sandi</h2>
          <div class="field"><label for="p-pw">Kata sandi baru (min. 8 karakter)</label><input class="input" id="p-pw" name="password" type="password" autocomplete="new-password" data-req="Isi kata sandi baru"><span class="err"></span></div>
          <div class="field"><label for="p-pw2">Ulangi kata sandi baru</label><input class="input" id="p-pw2" name="password2" type="password" autocomplete="new-password" data-req="Ulangi kata sandi"><span class="err"></span></div>
          <button class="btn btn-ghost" type="submit" style="justify-self:start">Simpan kata sandi</button></form>`;
    },
  };

  // Sapaan
  be.getProfile().then((p) => { $('[data-hello]', main).textContent = `Masuk sebagai ${p.full_name ? p.full_name + ' · ' : ''}${p.email}`; }).catch(() => {});

  main.addEventListener('click', async (e) => {
    const t = e.target;
    const tab = t.closest('[data-tab]'); if (tab) return show(tab.dataset.tab);
    if (t.closest('[data-logout]')) { await be.signOut(); location.assign(url('masuk/')); return; }
    const reload = t.closest('[data-reload]'); if (reload) { const id = reload.closest('[data-panel]').dataset.panel; return load(id); }
    const cancel = t.closest('[data-cancel]');
    if (cancel) {
      const reason = window.prompt(`Batalkan pesanan ${cancel.dataset.ref}? Tulis alasan singkat:`);
      if (reason === null) return;
      cancel.disabled = true;
      try { await be.rpc('cancel_booking', { p_booking_id: cancel.dataset.cancel, p_reason: reason.trim() || 'Dibatalkan pelanggan' }); toast('Pesanan dibatalkan'); load('pesanan'); loaded.delete('refund'); }
      catch (err) { toast(err.friendly || be.friendlyError(err)); cancel.disabled = false; }
      return;
    }
    if (t.closest('[data-read-all]')) { try { await be.rpc('mark_notifications_read', { p_ids: null }); load('notif'); } catch (err) { toast(err.friendly); } return; }
    const unfav = t.closest('[data-unfav]');
    if (unfav) { try { await be.rpc('toggle_favorite', { p_type: unfav.dataset.unfav, p_slug: unfav.dataset.slug }); load('favorit'); } catch (err) { toast(err.friendly); } }
  });

  main.addEventListener('submit', async (e) => {
    const form = e.target;
    e.preventDefault();
    if (!validate(form)) return;
    const d = formData(form);
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      if (form.matches('[data-profile]')) {
        const phone = (d.phone || '').replace(/[\s-]/g, '').replace(/^0/, '+62');
        if (phone && !/^\+?[0-9]{8,15}$/.test(phone)) throw Object.assign(new Error('phone'), { friendly: 'Nomor WhatsApp belum benar.' });
        await be.updateProfile({ full_name: d.full_name.trim(), phone: phone || null, city_id: d.city_id || null, marketing_opt_in: Boolean(d.marketing_opt_in), ...(form.elements.whatsapp_opt_in ? { whatsapp_opt_in: form.elements.whatsapp_opt_in.checked } : {}) });
        toast('Profil tersimpan');
      } else if (form.matches('[data-password]')) {
        if (d.password.length < 8) throw Object.assign(new Error('pw'), { friendly: 'Kata sandi minimal 8 karakter.' });
        if (d.password !== d.password2) throw Object.assign(new Error('pw'), { friendly: 'Kedua kata sandi tidak sama.' });
        await be.updatePassword(d.password);
        form.reset(); toast('Kata sandi baru tersimpan');
      } else if (form.matches('[data-support]')) {
        await be.createSupport({ category: d.category, subject: d.subject.trim(), body: d.body.trim() });
        toast('Pesan terkirim. Tim kami akan membalas.');
        load('bantuan');
      }
    } catch (err) {
      toast(err.friendly || be.friendlyError(err));
    } finally { btn.disabled = false; }
  });

  show(location.hash.slice(1));
}
