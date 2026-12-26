// VENOVIA AI Operations — dashboard internal (mode live). Hak akses & validasi ditegakkan di database (fungsi ops_*);
// menu yang tidak sesuai peran disembunyikan hanya demi kenyamanan. Tidak ada kunci rahasia di file ini.
import '../../styles/operasi.css';
import { $, $$, esc, url, num, todayISO } from '../core/util.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';
import { fmtDT, money, badge, table, form, values, errMsg, BOOKING_STATUS, LISTING_STATUS, PILLAR_LABEL } from '../core/dash.js';

const app = $('#ops');
let be, sb, roles = [], settings = null, view = null, timer = null, leave = null;
const rpc = (fn, args) => be.rpc(fn, args);
const has = (...r) => roles.includes('admin') || r.some((x) => roles.includes(x));

// ---------- Komponen kecil ----------
let toastEl, toastT;
const toast = (m) => { toastEl ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast' })); toastEl.setAttribute('role', 'status'); toastEl.textContent = m; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 3600); };
function modal(html) {
  const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.innerHTML = `<div>${html}</div>`;
  const prev = document.activeElement; const close = () => { m.remove(); prev?.focus?.(); };
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); }); m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.append(m); $('input, select, textarea, button', m)?.focus(); return { el: m, close };
}
const confirmBox = (title, text, action, danger = false) => new Promise((ok) => {
  const m = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="btn-row"><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-yes>${esc(action)}</button><button class="btn" type="button" data-close>Batal</button></div>`);
  $('[data-yes]', m.el).onclick = () => { m.close(); ok(true); };
});
const MSG = {
  WINDOW_CLOSED: 'Sudah lewat 24 jam sejak pesan terakhir pelanggan. Aturan Meta: balasan bebas tidak bisa dikirim sampai pelanggan menulis lagi.',
  WHATSAPP_NOT_CONFIGURED: 'WhatsApp belum disambungkan. Isi kredensial Meta di Supabase terlebih dahulu.', CLAUDE_NOT_CONFIGURED: 'Kunci Claude API belum diisi di Supabase.', SEND_FAILED: 'Meta menolak pesan ini.',
  SIMULATOR_DISABLED: 'Simulasi pembayaran tidak aktif di lingkungan ini.', NUMBER_INVALID: 'Ada nomor uji yang formatnya salah.', TABLE_HAS_BOOKING: 'Meja ini sedang ditahan atau sudah dipesan.', INVALID_STATE: 'Pesanan ini sudah lepas atau sudah terkonfirmasi.', NOT_PAYABLE: 'Pesanan ini tidak menunggu pembayaran.',
  FAILED: 'Server gagal memproses. Coba lagi.', AUTH_REQUIRED: 'Sesi habis. Masuk lagi.',
};
const CODES = { AI_GUARD: 'jawaban memuat angka atau status yang tidak ada di database', AI_TIMEOUT: 'waktu habis', AI_REFUSED: 'Claude menolak menjawab', AI_TOO_LONG: 'jawaban terlalu panjang', AI_TOO_MANY_STEPS: 'terlalu banyak langkah', AI_SCHEMA: 'format jawaban rusak',
  PRICE_CHANGED: 'harga berubah', CONFIRMATION_REQUIRED: 'pelanggan belum menyetujui ringkasan', CLUB_CLOSED_ON_DATE: 'klub tutup', TABLE_UNAVAILABLE: 'meja sudah diambil', PHONE_HIDDEN: 'nomor disembunyikan' };
const human = (t) => String(t || '').replace(/\b[A-Z]{2,}(?:_[A-Z]+)+\b/g, (c) => CODES[c] || c);
const explain = (e) => (/club_tables\w*_check/.test(e?.message) ? 'Deposit tidak boleh melebihi minimum spend.' : null) || MSG[String(e?.message || '').match(/[A-Z][A-Z_]{4,}/)?.[0]] || errMsg(e);
async function run(btn, fn) { if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); } try { return await fn(); } catch (e) { toast(explain(e)); } finally { if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } } }
async function server(action, body = {}) {
  const { data, error } = await sb.functions.invoke('whatsapp-admin', { body: { action, ...body } });
  if (error) { let d = {}; try { d = await error.context.json(); } catch { /* bukan JSON */ } throw Object.assign(new Error(d.error || 'FAILED'), { detail: d.detail }); }
  return data;
}
const fail = (e) => `<div class="notice bad">${esc(explain(e))}</div>`;
const empty = (t, s = '') => `<div class="empty"><b>${esc(t)}</b>${s ? `<span class="small">${esc(s)}</span>` : ''}</div>`;
const initials = (n) => (String(n || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim() || '?').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const tel = (p) => (p ? '+' + p : 'Nomor disembunyikan');
const ago = (ts) => { const s = (Date.now() - new Date(ts)) / 1000; return s < 60 ? 'baru saja' : s < 3600 ? `${Math.floor(s / 60)} mnt` : s < 86400 ? `${Math.floor(s / 3600)} jam` : `${Math.floor(s / 86400)} hr`; };
const usd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const demo = (d) => (d ? ' <span class="badge warn">DEMO</span>' : '');
const card = (title, body, right = '') => `<section class="card"><header><h2>${esc(title)}</h2>${right}</header>${body}</section>`;
const field = (n, l, t, x = {}) => ({ n, l, t, ...x });
const SENDER = { customer: 'Pelanggan', ai: 'AI', admin: 'Tim', app: 'Tim (dari HP)', system: 'Otomatis' };
const STATUS = { queued: 'antre', sending: 'mengirim', sent: 'terkirim', delivered: 'diterima', read: 'dibaca', failed: 'gagal', received: '' };
const SOURCE = { whatsapp: ['sky', 'WhatsApp AI'], website: ['', 'Website'], test: ['warn', 'Uji coba'] };
const PAY = { pending: ['warn', 'Menunggu'], paid: ['ok', 'Lunas'], expired: ['', 'Kedaluwarsa'], failed: ['bad', 'Gagal'], refunded: ['', 'Dikembalikan'], partially_refunded: ['', 'Dikembalikan sebagian'] };
const MEDIA = { image: 'Gambar', audio: 'Pesan suara', video: 'Video', document: 'Dokumen', sticker: 'Stiker', contacts: 'Kontak', location: 'Lokasi' };
const TOOL = { search_venues: 'Cari tempat', get_venue_details: 'Detail tempat', get_available_tables: 'Cek meja kosong', get_table_pricing: 'Harga meja', create_reservation: 'Buat reservasi', get_booking_status: 'Status pesanan', check_payment_status: 'Status bayar', handover_to_admin: 'Serahkan ke admin' };

// Kolom bertumpuk per hari (dua seri tetap: AI, Tim). Nilai juga ada di tabel laporan.
function chart(el, days, series) {
  const W = 700, H = 220, L = 30, B = 24, top = 8; const max = Math.max(4, ...days.map((d) => series.reduce((s, x) => s + d[x.k], 0)));
  const step = Math.ceil(max / 4), yMax = step * 4, y = (v) => top + (H - B - top) * (1 - v / yMax), slot = (W - L) / days.length, bw = Math.min(24, slot * 0.62), every = Math.ceil(days.length / 8);
  const lab = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  el.innerHTML = `<div class="legend">${series.length > 1 ? series.map((s) => `<span><i style="background:var(--${s.c})"></i>${esc(s.l)}</span>`).join('') : ''}</div><div class="chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(series.map((s) => s.l).join(' dan '))} per hari">
    ${[0, 1, 2, 3, 4].map((i) => `<line x1="${L}" x2="${W}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="#e6edf6" vector-effect="non-scaling-stroke"/>`).join('')}
    ${days.map((d, i) => { const x = L + slot * i + (slot - bw) / 2; let base = 0; const seg = series.filter((s) => d[s.k] > 0);
      return `<rect class="hit" tabindex="0" data-i="${i}" x="${L + slot * i}" y="${top}" width="${slot}" height="${H - B - top}" aria-label="${lab(d.date)}: ${series.map((s) => `${s.l} ${d[s.k]}`).join(', ')}"/><g pointer-events="none">${seg.map((s, j) => { const y1 = y(base + d[s.k]), h = y(base) - y1 - (j ? 2 : 0); base += d[s.k]; const r = j === seg.length - 1 ? Math.min(4, h) : 0;
        return `<path fill="var(--${s.c})" d="M${x} ${y1 + Math.max(h, 1)}V${y1 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y1 + Math.max(h, 1)}z"/>`; }).join('')}</g>`; }).join('')}
    </svg></div>`;
  const box = $('.chart', el), svg = $('svg', el);
  // teks sebagai HTML supaya tidak ikut meregang
  const ax = document.createElement('div'); ax.className = 'xs muted'; ax.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  ax.innerHTML = [0, 1, 2, 3, 4].map((i) => `<span style="position:absolute;left:0;top:${y(i * step) - 9}px">${num(i * step)}</span>`).join('') + days.map((d, i) => (i % every ? '' : `<span style="position:absolute;top:${H - 18}px;left:${((L + slot * (i + 0.5)) / W) * 100}%;transform:translateX(-50%);white-space:nowrap">${lab(d.date)}</span>`)).join('');
  box.append(ax);
  const hide = () => $('.tip', box)?.remove();
  const showTip = (e) => { const i = e.target.dataset?.i; if (i === undefined) return; hide(); const d = days[i], t = document.createElement('div'); t.className = 'tip';
    const h = document.createElement('div'); h.textContent = lab(d.date); t.append(h);
    for (const s of series) { const r = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b'), l = document.createElement('span'); k.style.background = s.c === 'c1' ? '#7cc4f7' : '#a9b8f5'; b.textContent = num(d[s.k]); l.textContent = s.l; r.append(k, b, l); t.append(r); }
    box.append(t); const p = (L + slot * (Number(i) + 0.5)) / W * box.clientWidth; t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, p - t.offsetWidth / 2)) + 'px'; };
  svg.addEventListener('pointerover', showTip); svg.addEventListener('focusin', showTip); svg.addEventListener('pointerleave', hide); svg.addEventListener('focusout', hide);
}

// ---------- Menu ----------
const chatRole = () => has('support');
const NAV = [
  ['', [['ringkasan', 'Ringkasan', 'chart', () => true]]],
  ['Percakapan', [['percakapan', 'Percakapan WhatsApp', 'chat', chatRole], ['handover', 'Menunggu admin', 'bolt', chatRole], ['aktivitas', 'Aktivitas AI', 'sparkle', chatRole], ['uji', 'Uji coba AI', 'expand', chatRole]]],
  ['Bisnis', [['reservasi', 'Reservasi', 'calendar', () => has('support', 'finance')], ['pembayaran', 'Pembayaran', 'wallet', () => has('support', 'finance')], ['pelanggan', 'Pelanggan', 'users', chatRole]]],
  ['Tempat dan harga', [['venue', 'Venue', 'venue', () => has('moderator', 'support')], ['klub', 'Klub', 'music', () => has('moderator', 'support')], ['meja', 'Meja', 'table', () => has('moderator', 'support')]]],
  ['Kelola', [['pengaturan', 'Pengaturan AI', 'shield', chatRole], ['laporan', 'Laporan', 'layers', () => true]]],
];
const ALL = NAV.flatMap(([, i]) => i);

if (!CONFIG.live) app.innerHTML = `<div class="empty" style="min-height:80dvh;align-content:center"><h1>Dashboard hanya ada di lingkungan uji (staging)</h1><p>Situs ini versi demo tanpa database.</p><a class="btn" href="${url('')}">Ke beranda</a></div>`;
else boot();

async function boot() {
  be = await import('../core/backend.js'); await be.requireUser(); sb = await be.getClient();
  try { roles = await rpc('my_staff_roles'); } catch (e) { app.innerHTML = `<div class="view">${fail(e)}</div>`; return; }
  if (!roles.length) { app.innerHTML = `<div class="empty" style="min-height:80dvh;align-content:center"><h1>Khusus tim VENOVIA</h1><p>Akun ini tidak punya peran staf. Peran diberikan oleh admin.</p><a class="btn" href="${url('')}">Ke beranda</a></div>`; return; }
  app.innerHTML = `<div class="shell"><aside class="side" id="side"><a class="brand" href="#ringkasan"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#1e8fe0"/><path d="M8 10l8 13 8-13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span>VENOVIA<small>AI Operations</small></span></a>
    <nav aria-label="Menu dashboard">${NAV.map(([g, items]) => { const ok = items.filter((i) => i[3]()); return ok.length ? `${g ? `<h3>${g}</h3>` : ''}${ok.map(([id, l, ic]) => `<a class="nav" href="#${id}" data-nav="${id}">${ICON[ic]}<span>${l}</span></a>`).join('')}` : ''; }).join('')}</nav>
    <footer><a href="${url('admin/')}">Konsol admin</a><button type="button" data-out>Keluar</button></footer></aside><button class="veil" type="button" aria-label="Tutup menu"></button>
    <main><div class="top"><button class="btn icon burger" type="button" aria-label="Buka menu" aria-expanded="false" aria-controls="side"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><h1 class="grow" data-title></h1><a class="mode" data-mode href="#pengaturan" hidden></a></div><div data-view></div></main></div>`;
  const nav = (v) => { document.body.classList.toggle('nav-open', v); $('.burger').setAttribute('aria-expanded', v); };
  $('.burger').onclick = () => nav(true); $('.veil').onclick = () => nav(false); addEventListener('keydown', (e) => { if (e.key === 'Escape') nav(false); });
  $('[data-out]').onclick = async () => { await be.signOut(); location.href = url('masuk/'); };
  addEventListener('hashchange', () => { nav(false); route(); });
  route(); refreshBadge(); setInterval(() => { if (!document.hidden) refreshBadge(); }, 20000);
}
async function refreshBadge() {
  try {
    const o = await rpc('ops_overview', { p_days: 1 }); const M = { off: 'AI mati', test: 'AI mode uji', live: 'AI aktif' };
    const m = $('[data-mode]'); m.hidden = false; m.textContent = M[o.mode]; m.className = 'mode ' + o.mode;
    const a = $('[data-nav="handover"]'); if (a) { $('.count', a)?.remove(); if (o.waiting) a.insertAdjacentHTML('beforeend', `<span class="count" aria-label="${o.waiting} menunggu">${o.waiting}</span>`); }
  } catch { /* coba lagi pada putaran berikutnya */ }
}
async function route() {
  clearInterval(timer); timer = null; leave?.(); leave = null;
  let [id, arg] = location.hash.slice(1).split('/'); if (!ALL.some(([x, , , ok]) => x === id && ok())) id = 'ringkasan';
  const my = (view = Symbol(id)); $('[data-title]').textContent = ALL.find(([x]) => x === id)[1]; $$('[data-nav]').forEach((a) => (a.dataset.nav === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const el = document.createElement('div'); el.className = id === 'percakapan' ? '' : 'view'; el.innerHTML = '<p class="muted">Memuat…</p>'; $('[data-view]').replaceChildren(el); scrollTo(0, 0);
  try { await VIEWS[id](el, arg, () => view === my); } catch (e) { if (view === my) el.innerHTML = fail(e); }
}
const every = (ms, fn) => { timer = setInterval(() => { if (!document.hidden) fn().catch(() => {}); }, ms); };
const search = (el, fn) => { let t; el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(fn, 300); }); };

const RANGE = (v) => `<select class="input" data-days aria-label="Rentang waktu">${[[1, 'Hari ini'], [7, '7 hari terakhir'], [30, '30 hari terakhir'], [90, '90 hari terakhir']].map(([d, l]) => `<option value="${d}"${d === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const kpi = (v, l, s = '', alert = false) => `<div class="kpi${alert ? ' alert' : ''}"><span>${esc(l)}</span><b>${v}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
const AI_TEAM = [{ k: 'ai', l: 'Dijawab AI', c: 'c1' }, { k: 'human', l: 'Dijawab tim', c: 'c2' }];
const secs = (s) => (s == null ? '–' : s < 90 ? `${Math.round(s)} dtk` : `${Math.round(s / 60)} mnt`);

const VIEWS = {
  async ringkasan(el) {
    el.innerHTML = `<div class="filters">${RANGE(7)}</div><div data-b class="stack"></div>`;
    const load = async () => {
      const o = await rpc('ops_overview', { p_days: Number($('[data-days]', el).value) });
      $('[data-b]', el).innerHTML = `${o.mode === 'off' ? `<div class="notice warn">AI sedang mati, jadi pesan WhatsApp tidak dijawab otomatis. ${has() ? '<a href="#pengaturan">Buka pengaturan AI</a>' : ''}</div>` : ''}
        <div class="kpis">${kpi(o.waiting, 'Menunggu admin', 'saat ini', o.waiting > 0)}${kpi(num(o.conversations), 'Percakapan')}${kpi(num(o.messages_in), 'Pesan masuk')}${kpi(secs(o.median_reply_seconds), 'Waktu balas AI', 'nilai tengah')}
        ${kpi(num(o.reservations), 'Reservasi dari WhatsApp', `${o.reservations_confirmed} terkonfirmasi`)}${kpi(money(o.deposits_paid), 'Deposit diterima', 'dari WhatsApp')}${kpi(num(o.handovers), 'Diserahkan ke admin')}${kpi(usd(o.ai_cost_usd), 'Perkiraan biaya AI', `${o.ai_errors} galat AI, ${o.failed_sends} gagal kirim`)}</div>
        <div class="grid2">${card('Balasan per hari', '<div data-c></div>')}${card('Reservasi WhatsApp per hari', '<div data-r></div>')}</div>
        ${card('Alasan diserahkan ke admin', reasons(o.handover_reasons))}`;
      const days = o.daily; if (days.length < 2) { $('[data-c]', el).innerHTML = `<p><b>${num(days[0].ai)}</b> dijawab AI, <b>${num(days[0].human)}</b> dijawab tim.</p>`; $('[data-r]', el).innerHTML = `<p><b>${num(days[0].reservations)}</b> reservasi.</p>`; return; }
      chart($('[data-c]', el), days, AI_TEAM); chart($('[data-r]', el), days, [{ k: 'reservations', l: 'Reservasi', c: 'c1' }]);
    };
    $('[data-days]', el).onchange = () => load().catch((e) => toast(explain(e))); await load();
  },

  async percakapan(el, arg, alive) {
    let current = arg || null, filter = 'all', last = '';
    el.innerHTML = `<div class="chat"><div class="list"><div class="head"><input class="input" type="search" placeholder="Cari nama atau nomor" aria-label="Cari percakapan"><select class="input" aria-label="Saring percakapan">${[['all', 'Semua percakapan'], ['waiting', 'Menunggu admin'], ['human', 'Ditangani tim'], ['ai', 'Ditangani AI'], ['unread', 'Belum dibaca']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div><div class="items"></div></div>
      <div class="thread">${empty('Pilih percakapan', 'Riwayat pesan dan tombol ambil alih muncul di sini.')}</div><aside class="info" aria-label="Detail pelanggan"></aside></div>`;
    const root = $('.chat', el), items = $('.items', el), thread = $('.thread', el), info = $('.info', el), qEl = $('input', el);
    const list = async () => {
      const rows = await rpc('ops_conversations', { p_filter: filter, p_q: qEl.value.trim() || null, p_limit: 100, p_offset: 0 }); if (!alive()) return;
      items.innerHTML = rows.length ? rows.map((c) => `<button class="item" type="button" data-id="${c.id}"${c.id === current ? ' aria-current="true"' : ''}><span class="av">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name || tel(c.phone))}</b><span class="last">${c.last ? `${c.last.sender === 'customer' ? '' : SENDER[c.last.sender] + ': '}${esc(c.last.body || MEDIA[c.last.type] || 'Pesan')}` : ''}</span><span>${stateBadge(c)}</span></span><span class="meta">${ago(c.last_message_at)}${c.unread_count ? `<span class="count${c.needs_human || c.handler === 'human' ? '' : ' calm'}">${c.unread_count}</span>` : ''}</span></button>`).join('')
        : empty(qEl.value || filter !== 'all' ? 'Tidak ada yang cocok' : 'Belum ada percakapan', filter === 'all' && !qEl.value ? 'Percakapan muncul otomatis setelah WhatsApp tersambung.' : '');
    };
    const open = async (id, force) => {
      const d = await rpc('ops_conversation', { p_id: id, p_after: null }); if (!alive() || current !== id) return;
      const sig = JSON.stringify([d.conversation, d.messages.map((m) => [m.id, m.status]), d.bookings, d.customer.notes, d.customer.is_blocked]); if (!force && sig === last) return; last = sig;
      if (d.conversation.unread_count) rpc('ops_mark_read', { p_id: id }).catch(() => {});
      paint(d);
    };
    const paint = (d) => {
      const c = d.conversation, cu = d.customer, draft = $('textarea', thread)?.value || '', focus = document.activeElement === $('textarea', thread), old = $('.msgs', thread), stick = !old || old.scrollHeight - old.scrollTop - old.clientHeight < 80, pos = old?.scrollTop;
      const human = c.handler === 'human';
      thread.innerHTML = `<div class="bar"><button class="btn icon back" type="button" aria-label="Kembali ke daftar">${ICON.left}</button><div class="grow who"><b>${esc(cu.display_name || tel(cu.wa_phone))}</b><div class="small muted">${esc(tel(cu.wa_phone))}</div></div>${stateBadge(c)}
          ${human ? '<button class="btn btn-primary btn-sm" type="button" data-give>Kembalikan ke AI</button>' : '<button class="btn btn-danger btn-sm" type="button" data-take>Ambil alih</button>'}<button class="btn btn-sm" type="button" data-info>Detail</button></div>
        ${c.needs_human ? `<div class="notice bad" style="border-radius:0;border-width:0 0 1px"><b>Butuh admin.</b> ${esc(human(c.handover_reason))}</div>` : ''}
        <div class="msgs" tabindex="0" aria-label="Pesan">${bubbles(d.messages)}${c.thinking ? '<p class="thinking">AI sedang menyiapkan jawaban…</p>' : ''}</div>
        <div class="composer">${c.window_open ? `<form><textarea class="input" name="t" rows="1" maxlength="4000" placeholder="Tulis balasan" aria-label="Tulis balasan"></textarea><button class="btn btn-primary" type="submit">Kirim</button></form>${human ? '' : '<p class="xs muted">Mengirim balasan otomatis mengambil alih percakapan dari AI.</p>'}` : `<p class="small muted">${MSG.WINDOW_CLOSED}</p>`}</div>`;
      const box = $('.msgs', thread), ta = $('textarea', thread); box.scrollTop = stick ? box.scrollHeight : pos; if (ta) { ta.value = draft; if (focus) ta.focus(); }
      const act = (fn, done) => async (e) => run(e.currentTarget, async () => { await fn(); toast(done); await Promise.all([open(c.id, true), list()]); refreshBadge(); });
      $('.back', thread).onclick = () => { root.classList.remove('open'); current = null; history.replaceState(null, '', '#percakapan'); list(); };
      const take = $('[data-take]', thread), give = $('[data-give]', thread); if (take) take.onclick = act(() => rpc('ops_take_over', { p_id: c.id, p_take: true }), 'Percakapan diambil alih. AI berhenti menjawab.');
      if (give) give.onclick = act(() => rpc('ops_take_over', { p_id: c.id, p_take: false }), 'AI akan menjawab pesan berikutnya.');
      $('[data-info]', thread).onclick = () => root.classList.toggle('show-info');
      $('form', thread)?.addEventListener('submit', (e) => { e.preventDefault(); const body = ta.value.trim(); if (!body) return; run($('button', e.target), async () => {
        try { await server('send', { conversation_id: c.id, body }); ta.value = ''; } catch (er) { await open(c.id, true); throw er.detail ? new Error(`Meta menolak: ${er.detail}`) : er; } await Promise.all([open(c.id, true), list()]); }); });
      ta?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(min-width: 901px)').matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
      if (!info.contains(document.activeElement)) {
        info.innerHTML = `<div class="row between"><h2>Pelanggan</h2><button class="btn btn-sm" type="button" data-info>Tutup</button></div><div class="stack small"><div><b>${esc(cu.display_name || 'Tanpa nama')}</b><br>${esc(tel(cu.wa_phone))}<br><span class="muted">Sejak ${fmtDT(cu.first_seen_at)}</span></div>
          <label class="check"><input type="checkbox" data-ai${c.ai_enabled ? ' checked' : ''}><span>AI boleh menjawab percakapan ini</span></label>${c.ai_resume_at && human ? `<p class="muted">Dibalas dari HP. AI kembali aktif ${fmtDT(c.ai_resume_at)}.</p>` : ''}
          <form data-n class="stack"><div class="field"><label for="cn">Catatan internal</label><textarea class="input" id="cn" name="notes" rows="3" maxlength="2000">${esc(cu.notes || '')}</textarea></div><label class="check"><input type="checkbox" name="blocked"${cu.is_blocked ? ' checked' : ''}><span>Blokir dari jawaban AI</span></label><button class="btn btn-sm" type="submit">Simpan catatan</button></form></div>
          <div class="stack"><h2>Pesanan</h2>${d.bookings.length ? d.bookings.map((b) => `<div class="bk"><span class="row between"><b>${esc(b.reference)}</b>${badge(BOOKING_STATUS, b.status)}</span><span>${esc(b.place || '')}</span><span class="muted">${esc(b.starts_at_text || '')}</span><span>Deposit ${esc(b.due_now_text)}</span></div>`).join('') : '<p class="small muted">Belum ada pesanan.</p>'}</div>`;
        $('[data-info]', info).onclick = () => root.classList.remove('show-info');
        $('[data-ai]', info).onchange = (e) => { const on = e.target.checked; run(null, async () => { await rpc('ops_set_ai_enabled', { p_id: c.id, p_enabled: on }); toast(on ? 'AI dinyalakan untuk percakapan ini.' : 'AI dimatikan untuk percakapan ini.'); e.target.blur(); await Promise.all([open(c.id, true), list()]); }); };
        $('[data-n]', info).onsubmit = (e) => { e.preventDefault(); const f = e.target; run($('button', f), async () => { await rpc('ops_update_customer', { p_id: cu.id, p_notes: f.notes.value, p_blocked: f.blocked.checked }); toast('Tersimpan.'); }); };
      }
    };
    const pick = (id) => { current = id; last = ''; root.classList.add('open'); root.classList.remove('show-info'); history.replaceState(null, '', '#percakapan/' + id); thread.innerHTML = '<p class="boot">Memuat…</p>'; info.innerHTML = ''; $$('.item', items).forEach((b) => (b.dataset.id === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); open(id, true).catch((e) => { thread.innerHTML = fail(e); }); };
    items.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); };
    $('.list select', el).onchange = (e) => { filter = e.target.value; run(null, list); }; search(qEl, () => run(null, list));
    await list(); if (current) pick(current);
    every(5000, async () => { await Promise.all([list(), current && open(current)]); });
  },

  async handover(el, _a, alive) {
    const load = async () => { const rows = await rpc('ops_conversations', { p_filter: 'waiting', p_q: null, p_limit: 100, p_offset: 0 }); if (!alive()) return;
      el.innerHTML = card('Pelanggan yang menunggu tim', table(rows.sort((a, b) => new Date(a.handover_at) - new Date(b.handover_at)), [
        { h: 'Pelanggan', f: (c) => `<b>${esc(c.name || 'Tanpa nama')}</b><br><span class="muted">${esc(tel(c.phone))}</span>` }, { h: 'Alasan', f: (c) => esc(human(c.handover_reason || '–')) }, { h: 'Menunggu', f: (c) => ago(c.handover_at) },
        { h: 'Batas 24 jam', f: (c) => (c.window_open ? '<span class="badge ok">Bisa dibalas</span>' : '<span class="badge bad">Lewat</span>') }, { h: '', f: (c) => `<a class="btn btn-primary btn-sm" href="#percakapan/${c.id}">Buka chat</a>` }], 'Tidak ada pelanggan yang menunggu.')); };
    await load(); every(10000, load);
  },

  async aktivitas(el) {
    el.innerHTML = `<div class="filters"><select class="input" name="k" aria-label="Jenis">${[['', 'Semua aktivitas'], ['tool', 'Alat yang dipakai'], ['guard', 'Jawaban yang ditahan'], ['handover', 'Diserahkan ke admin'], ['error', 'Galat'], ['model', 'Panggilan Claude']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><label class="check"><input type="checkbox" name="e"><span>Hanya yang bermasalah</span></label><button class="btn" type="button" data-r>Muat ulang</button></div>${card('Log AI', '<div data-l></div>')}`;
    const KIND = { model: ['', 'Claude'], tool: ['sky', 'Alat'], guard: ['warn', 'Ditahan'], handover: ['warn', 'Ke admin'], error: ['bad', 'Galat'] }; let rows = [];
    const load = async (more) => {
      const r = await rpc('ops_ai_logs', { p_kind: $('[name=k]', el).value || null, p_conversation: null, p_only_errors: $('[name=e]', el).checked, p_before: more ? rows.at(-1)?.id : null, p_limit: 50 }); rows = more ? rows.concat(r) : r;
      $('[data-l]', el).innerHTML = table(rows, [{ h: 'Waktu', f: (l) => fmtDT(l.created_at) }, { h: 'Pelanggan', f: (l) => (l.channel === 'playground' ? 'Uji coba' : l.conversation_id ? `<a href="#percakapan/${l.conversation_id}">${esc(l.customer || 'Tanpa nama')}</a>` : '–') }, { h: 'Jenis', f: (l) => badge(KIND, l.kind) },
        { h: 'Rincian', f: (l) => `${esc(l.kind === 'tool' ? TOOL[l.tool_name] || l.tool_name : l.kind === 'model' ? l.model : human(l.output?.reason || l.error))}${l.ok || l.kind !== 'tool' ? '' : ` <span class="badge bad">${esc(human(l.error || 'gagal'))}</span>`}${l.input || (l.output && l.kind !== 'model' && l.kind !== 'handover') ? `<details><summary>Lihat data</summary><pre>${esc(JSON.stringify({ masukan: l.input ?? undefined, hasil: l.output ?? undefined }, null, 1))}</pre></details>` : ''}` },
        { h: 'Durasi', f: (l) => (l.latency_ms == null ? '–' : `${(l.latency_ms / 1000).toFixed(1)} dtk`), cls: 'num' }, { h: 'Biaya', f: (l) => (l.cost_usd == null ? '–' : '$' + Number(l.cost_usd).toFixed(4)), cls: 'num' }], 'Belum ada aktivitas AI.') + (r.length === 50 ? '<div class="btn-row" style="margin-top:32px"><button class="btn" type="button" data-more>Muat lebih banyak</button></div>' : '');
      const m = $('[data-more]', el); if (m) m.onclick = () => run(m, () => load(true));
    };
    $('.filters', el).onchange = () => run(null, () => load()); $('[data-r]', el).onclick = (e) => run(e.currentTarget, () => load()); await load();
  },

  async uji(el, _a, alive) {
    let conv = null;
    el.innerHTML = `<div class="notice">Tulis seperti pelanggan. Pesan tidak dikirim ke WhatsApp, dan AI hanya bisa memesan klub berlabel DEMO. Setiap jawaban memakai kuota Claude API.</div><section class="card play"><header><h2>Uji coba AI</h2><button class="btn btn-sm" type="button" data-reset>Mulai ulang</button></header><div class="chatbox"><div class="msgs" tabindex="0" aria-label="Pesan uji"></div><div class="composer"><form><textarea class="input" rows="1" maxlength="2000" placeholder="Contoh: Halo, ada meja untuk 4 orang Sabtu ini?" aria-label="Pesan uji"></textarea><button class="btn btn-primary" type="submit">Kirim</button></form></div></div><div data-bk></div></section>`;
    const box = $('.msgs', el), ta = $('textarea', el);
    const paint = async () => { if (!conv) { box.innerHTML = empty('Belum ada pesan'); return; } const d = await rpc('ops_conversation', { p_id: conv, p_after: null }); if (!alive()) return;
      box.innerHTML = d.messages.length ? bubbles(d.messages) + (d.conversation.needs_human ? `<div class="notice warn">AI menyerahkan percakapan ini ke admin: ${esc(human(d.conversation.handover_reason))}. Tekan "Mulai ulang" untuk mencoba lagi.</div>` : '') : empty('Belum ada pesan'); box.scrollTop = box.scrollHeight;
      const held = d.bookings.filter((b) => ['held', 'awaiting_payment'].includes(b.status)); $('[data-bk]', el).innerHTML = held.map((b) => `<div class="bk" style="margin-top:12px"><span class="row between"><b>${esc(b.reference)}</b>${badge(BOOKING_STATUS, b.status)}</span><span>${esc(b.place)} · ${esc(b.starts_at_text)}</span><button class="btn btn-sm" type="button" data-sim="${b.booking_id}">Simulasikan deposit ${esc(b.due_now_text)} dibayar</button></div>`).join('');
      $$('[data-sim]', el).forEach((b) => { b.onclick = () => run(b, async () => { await server('simulate_payment', { booking_id: b.dataset.sim }); toast('Pembayaran disimulasikan.'); await paint(); }); }); };
    $('form', el).onsubmit = (e) => { e.preventDefault(); const body = ta.value.trim(); if (!body) return; run($('button', e.target), async () => { ta.value = ''; $('.empty', box)?.remove(); box.insertAdjacentHTML('beforeend', `<div class="msg">${esc(body)}</div><p class="thinking">AI sedang menyiapkan jawaban…</p>`); box.scrollTop = box.scrollHeight;
      try { const r = await server('playground', { body }); conv = r.conversation_id; if (r.status !== 'replied') toast(r.status === 'error' ? `AI gagal menjawab: ${human(r.reason)}` : `AI tidak menjawab (${{ human: 'sudah diserahkan ke admin', busy: 'masih memproses' }[r.reason] || r.reason})`); } catch (er) { ta.value = body; throw er; } finally { await paint(); } }); };
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); } });
    $('[data-reset]', el).onclick = (e) => run(e.currentTarget, async () => { conv = (await rpc('ops_playground_send', { p_body: '', p_reset: true })).conversation_id; await paint(); });
    conv = (await rpc('ops_playground_send', { p_body: '', p_reset: false })).conversation_id; await paint();
  },

  async reservasi(el) {
    el.innerHTML = `<div class="filters"><input class="input" type="search" placeholder="Cari kode, nama, atau nomor" aria-label="Cari reservasi"><select class="input" name="s" aria-label="Asal">${[['all', 'Semua asal'], ['whatsapp', 'WhatsApp AI'], ['website', 'Website'], ['test', 'Uji coba']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><select class="input" name="t" aria-label="Status"><option value="">Semua status</option>${Object.entries(BOOKING_STATUS).filter(([k]) => k !== 'draft').map(([k, v]) => `<option value="${k}">${v[1]}</option>`).join('')}</select></div>${card('Reservasi dari website dan WhatsApp', '<div data-l></div>')}`;
    const load = async () => { const rows = await rpc('ops_reservations', { p_source: $('[name=s]', el).value, p_status: $('[name=t]', el).value || null, p_q: $('[type=search]', el).value.trim() || null, p_limit: 100, p_offset: 0 });
      $('[data-l]', el).innerHTML = table(rows, [{ h: 'Kode', f: (b) => `<b>${esc(b.reference)}</b><br>${badge(SOURCE, b.source)}` }, { h: 'Tempat', f: (b) => `${esc(b.place || '–')}${demo(b.is_demo)}<br><span class="muted">${esc(b.items || PILLAR_LABEL[b.pillar])}</span>` }, { h: 'Waktu', f: (b) => fmtDT(b.starts_at) }, { h: 'Pemesan', f: (b) => `${esc(b.contact_name || '–')}<br><span class="muted">${esc(b.contact_phone || '')}</span>` }, { h: 'Tamu', f: (b) => b.guest_count ?? '–', cls: 'num' },
        { h: 'Dibayar', f: (b) => `${money(b.amount_paid)}<br><span class="muted">dari ${money(b.amount_due_now)}</span>`, cls: 'num' }, { h: 'Status', f: (b) => badge(BOOKING_STATUS, b.status) + (['held', 'awaiting_payment'].includes(b.status) && b.hold_expires_at ? `<br><span class="xs muted">sampai ${fmtDT(b.hold_expires_at)}</span>` : '') },
        { h: '', f: (b) => `<div class="btn-row">${b.conversation_id && b.source === 'whatsapp' && chatRole() ? `<a class="btn btn-sm" href="#percakapan/${b.conversation_id}">Chat</a>` : ''}${chatRole() && ['held', 'awaiting_payment'].includes(b.status) ? `<button class="btn btn-sm" type="button" data-ext="${b.id}">Tambah waktu</button>` : ''}</div>` }], 'Tidak ada reservasi yang cocok.');
      $$('[data-ext]', el).forEach((x) => { x.onclick = () => { const m = modal(`<h2>Tambah waktu bayar</h2><p class="small muted">Meja tetap terkunci untuk pelanggan ini sampai waktu baru habis.</p>${form([field('m', 'Berlaku dari sekarang', 'select', { o: [[30, '30 menit'], [60, '1 jam'], [180, '3 jam'], [1440, '24 jam']] })], {}, { submit: 'Tambah waktu' })}`); $('form', m.el).onsubmit = (e) => { e.preventDefault(); run($('button', e.target), async () => { await rpc('ops_extend_hold', { p_booking_id: x.dataset.ext, p_minutes: Number(values(e.target).m) }); m.close(); toast('Waktu bayar ditambah.'); await load(); }); }; }; }); };
    $('.filters', el).onchange = () => run(null, load); search($('[type=search]', el), () => run(null, load)); await load();
  },

  async pembayaran(el) {
    el.innerHTML = `<div class="filters"><select class="input" aria-label="Status">${[['', 'Semua status'], ['pending', 'Menunggu'], ['paid', 'Lunas'], ['expired', 'Kedaluwarsa'], ['failed', 'Gagal']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>${card('Pembayaran', '<div data-l></div>')}<p class="small muted">Status berubah otomatis dari penyedia pembayaran dan tidak bisa diubah manual di sini. Refund dan pencairan ada di <a href="${url('admin/')}#keuangan">konsol admin</a>.</p>`;
    const rows = (await rpc('ops_reservations', { p_source: 'all', p_status: null, p_q: null, p_limit: 200, p_offset: 0 })).flatMap((b) => (b.payments || []).map((p) => ({ ...p, b }))).sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
    const load = () => { const s = $('select', el).value; $('[data-l]', el).innerHTML = table(rows.filter((p) => !s || p.status === s), [{ h: 'Dibuat', f: (p) => fmtDT(p.created_at) }, { h: 'Pesanan', f: (p) => `<b>${esc(p.b.reference)}</b><br>${badge(SOURCE, p.b.source)}` }, { h: 'Pemesan', f: (p) => esc(p.b.contact_name || '–') }, { h: 'Jumlah', f: (p) => money(p.amount), cls: 'num' }, { h: 'Metode', f: (p) => (p.provider === 'simulator' ? '<span class="badge warn">Simulasi</span>' : esc([p.provider, p.method].filter(Boolean).join(' · '))) }, { h: 'Status', f: (p) => badge(PAY, p.status) }, { h: 'Dibayar', f: (p) => fmtDT(p.paid_at) }], 'Belum ada pembayaran.'); };
    $('select', el).onchange = load; load();
  },

  async pelanggan(el) {
    el.innerHTML = `<div class="filters"><input class="input" type="search" placeholder="Cari nama atau nomor" aria-label="Cari pelanggan"></div>${card('Pelanggan WhatsApp', '<div data-l></div>')}`;
    const load = async () => { const rows = await rpc('ops_customers', { p_q: $('input', el).value.trim() || null, p_limit: 200, p_offset: 0 }); $('[data-l]', el).innerHTML = table(rows, [{ h: 'Pelanggan', f: (c) => `<b>${esc(c.display_name || 'Tanpa nama')}</b>${c.is_blocked ? ' <span class="badge bad">Diblokir</span>' : ''}<br><span class="muted">${esc(tel(c.wa_phone))}</span>` }, { h: 'Catatan', f: (c) => esc(c.notes || '–') }, { h: 'Pesanan', f: (c) => c.bookings, cls: 'num' }, { h: 'Total dibayar', f: (c) => money(c.spent), cls: 'num' }, { h: 'Terakhir aktif', f: (c) => fmtDT(c.last_seen_at) }, { h: '', f: (c) => (c.conversation_id ? `<a class="btn btn-sm" href="#percakapan/${c.conversation_id}">Buka chat</a>` : '') }], 'Belum ada pelanggan WhatsApp.'); };
    search($('input', el), () => run(null, load)); await load();
  },

  venue: (el) => listing(el, 'venue'),
  klub: (el) => listing(el, 'club'),

  async meja(el, arg) {
    const clubs = await rpc('ops_listing', { p_kind: 'club' }); if (!clubs.length) { el.innerHTML = empty('Belum ada klub'); return; }
    const pick = clubs.find((c) => c.id === arg) || clubs[0];
    el.innerHTML = `<div class="filters"><select class="input" name="c" aria-label="Klub">${clubs.map((c) => `<option value="${c.id}"${c === pick ? ' selected' : ''}>${esc(c.name)}${c.is_demo ? ' (DEMO)' : ''}</option>`).join('')}</select><input class="input" type="date" name="d" value="${pick.next_session || todayISO()}" aria-label="Tanggal"></div>${card('Meja dan harga', '<div data-l></div>')}`;
    const ST = { available: ['ok', 'Kosong'], held: ['warn', 'Ditahan'], reserved: ['sky', 'Dipesan'], unavailable: ['', 'Ditutup'] };
    const load = async () => { const d = await rpc('ops_club_tables', { p_club_id: $('[name=c]', el).value, p_date: $('[name=d]', el).value }), s = d.session, mult = Number(s?.multiplier || 1);
      $('[data-l]', el).innerHTML = (s ? (mult !== 1 ? `<p class="notice" style="margin-bottom:14px">Malam ini memakai pengali harga ${mult}×. Kolom "Malam ini" adalah harga yang dilihat pelanggan.</p>` : '') : '<p class="notice warn" style="margin-bottom:14px">Klub tidak punya jadwal buka pada tanggal ini.</p>') + table(d.tables, [{ h: 'Meja', f: (t) => `<b>${esc(t.code)}</b><br><span class="muted">${esc(t.category)}</span>` }, { h: 'Kapasitas', f: (t) => t.capacity, cls: 'num' }, { h: 'Min. spend dasar', f: (t) => money(t.min_spend), cls: 'num' }, { h: 'Deposit dasar', f: (t) => money(t.deposit_amount), cls: 'num' }, { h: 'Malam ini', f: (t) => (s ? `${money(Math.round(t.min_spend * mult))}<br><span class="muted">deposit ${money(Math.round(t.deposit_amount * mult))}</span>` : '–'), cls: 'num' },
        { h: 'Status', f: (t) => (!t.is_active ? '<span class="badge">Nonaktif</span>' : t.status ? badge(ST, t.status) + (t.booking ? `<br><span class="xs muted">${esc(t.booking)}</span>` : '') : '–') }, { h: '', f: (t) => `<div class="btn-row">${has('moderator') ? `<button class="btn btn-sm" type="button" data-edit="${t.id}">Ubah</button>` : ''}${s && t.is_active && (t.blocked || t.status === 'available') ? `<button class="btn btn-sm" type="button" data-block="${t.id}">${t.blocked ? 'Buka' : 'Tutup malam ini'}</button>` : ''}</div>` }], 'Klub ini belum punya meja.');
      const by = (id) => d.tables.find((t) => t.id === id);
      $$('[data-edit]', el).forEach((b) => { b.onclick = () => edit('table', by(b.dataset.edit), `Meja ${by(b.dataset.edit).code}`, [field('min_spend', 'Minimum spend dasar (Rp)', 'number', { req: 1, attrs: 'min="0" step="1000"' }), field('deposit_amount', 'Deposit dasar (Rp)', 'number', { req: 1, attrs: 'min="0" step="1000"' }), field('capacity', 'Kapasitas', 'number', { req: 1, attrs: 'min="1"' }), field('is_active', 'Meja aktif', 'checkbox')], load); });
      $$('[data-block]', el).forEach((b) => { b.onclick = () => run(b, async () => { const t = by(b.dataset.block); await rpc('ops_block_table', { p_table_id: t.id, p_session_id: s.id, p_block: !t.blocked, p_reason: null }); toast(t.blocked ? `Meja ${t.code} dibuka.` : `Meja ${t.code} ditutup untuk malam ini.`); await load(); }); }); };
    $('.filters', el).onchange = (e) => { if (e.target.name === 'c') { const c = clubs.find((x) => x.id === e.target.value); if (c.next_session) $('[name=d]', el).value = c.next_session; } run(null, load); }; await load();
  },

  async pengaturan(el) {
    settings = await rpc('ops_settings'); const ro = !has();
    el.innerHTML = `${card('Kesiapan sambungan', '<div data-st><p class="muted">Memeriksa…</p></div>')}${card('Pengaturan AI', `${ro ? '<p class="notice" style="margin-bottom:14px">Hanya admin yang bisa mengubah pengaturan.</p>' : ''}${form([
      field('mode', 'Mode AI', 'select', { o: [['off', 'Mati: AI tidak menjawab siapa pun'], ['test', 'Uji: hanya nomor uji di bawah'], ['live', 'Aktif: semua pelanggan']], full: true }),
      field('test_numbers', 'Nomor uji (satu per baris)', 'textarea', { rows: 2, full: true, hint: 'Contoh: 0812 3456 7890' }),
      field('model', 'Model Claude', 'select', { o: [['claude-opus-5-6', 'Opus 5.6: paling cermat'], ['claude-sonnet-5-6', 'Sonnet 5.6: setengah harga Opus'], ['claude-haiku-5-5', 'Haiku 5.5: paling murah']] }),
      field('effort', 'Tingkat kecermatan', 'select', { o: [['low', 'Rendah: lebih cepat dan hemat'], ['medium', 'Sedang (disarankan)'], ['high', 'Tinggi: lebih lambat']] }),
      field('assistant_name', 'Nama asisten', 'text', { req: 1 }), field('app_reply_pause_minutes', 'Jeda AI setelah tim membalas dari HP (menit)', 'number', { req: 1, attrs: 'min="5" max="10080"' }),
      field('business_info', 'Informasi tambahan untuk AI', 'textarea', { rows: 6, full: true, hint: 'Misalnya jam kerja tim atau aturan umum. Jangan tulis harga meja di sini, karena harga selalu diambil dari database.' }),
      field('handover_message', 'Pesan saat AI tidak bisa menjawab', 'textarea', { rows: 2, full: true, req: 1 }),
      field('max_replies_per_hour', 'Batas balasan AI per pelanggan per jam', 'number', { req: 1, attrs: 'min="1" max="200"' }), field('max_replies_per_day', 'Batas balasan AI semua pelanggan per hari', 'number', { req: 1, attrs: 'min="1" max="100000"' }),
    ], { ...settings, test_numbers: settings.test_numbers.join('\n') }, { submit: 'Simpan pengaturan' })}`, settings.updated_by_name ? `<span class="xs muted">Diubah ${fmtDT(settings.updated_at)} oleh ${esc(settings.updated_by_name)}</span>` : '')}`;
    const f = $('form', el); if (ro) $$('input, select, textarea, button', f).forEach((x) => { x.disabled = true; });
    f.onsubmit = async (e) => { e.preventDefault(); const v = values(f);
      if (v.mode === 'live' && settings.mode !== 'live' && !(await confirmBox('Aktifkan AI untuk semua pelanggan?', 'Mulai sekarang AI membalas setiap orang yang menulis ke nomor WhatsApp VENOVIA.', 'Aktifkan AI'))) return;
      run($('[type=submit]', f), async () => { await rpc('ops_save_settings', { p: { ...settings, ...v, business_info: v.business_info || '', test_numbers: (v.test_numbers || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean) } }); settings = await rpc('ops_settings'); toast('Pengaturan tersimpan.'); refreshBadge(); }); };
    const st = $('[data-st]', el);
    try { const s = await server('status'); const line = (ok, t, d) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="badge ${ok ? 'ok' : 'warn'}">${ok ? 'Terisi' : 'Belum'}</span><span><b>${t}</b> <span class="muted small">${esc(d)}</span></span></div>`;
      st.innerHTML = `<div class="stack">${line(s.claude, 'Claude API', 'ANTHROPIC_API_KEY')}${line(s.whatsapp_send, 'WhatsApp: kirim pesan', 'WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID')}${line(s.whatsapp_webhook, 'WhatsApp: terima pesan', 'WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN')}${line(s.cron, 'Pengirim terjadwal', 'WHATSAPP_CRON_SECRET')}
        ${line(s.payments === 'xendit', 'Pembayaran', s.payments === 'xendit' ? 'Xendit' : s.payments === 'simulator' ? 'Mode simulasi, tanpa uang sungguhan' : 'XENDIT_SECRET_KEY')}<p class="small muted">"Terisi" berarti kuncinya sudah ada, belum tentu benar. Alamat webhook untuk Meta:<br><code>${esc(s.webhook_url)}</code></p></div>`;
    } catch (e) { st.innerHTML = `<p class="notice warn">Status belum bisa dibaca: ${esc(explain(e))}</p>`; }
  },

  async laporan(el) {
    el.innerHTML = `<div class="filters">${RANGE(30)}<button class="btn" type="button" data-csv>Unduh CSV</button></div><div data-b class="stack"></div>`; let o;
    const load = async () => { o = await rpc('ops_overview', { p_days: Number($('[data-days]', el).value) }); const total = Number(o.replies_ai) + Number(o.replies_human);
      $('[data-b]', el).innerHTML = `<div class="kpis">${kpi(total ? Math.round(o.replies_ai / total * 100) + '%' : '–', 'Balasan oleh AI', `${num(o.replies_ai)} dari ${num(total)}`)}${kpi(o.conversations ? Math.round(o.reservations / o.conversations * 100) + '%' : '–', 'Reservasi per percakapan', `${o.reservations} reservasi`)}${kpi(o.reservations ? Math.round(o.reservations_confirmed / o.reservations * 100) + '%' : '–', 'Reservasi yang dibayar', `${o.reservations_confirmed} terkonfirmasi`)}${kpi(o.conversations ? usd(o.ai_cost_usd / o.conversations) : '–', 'Biaya AI per percakapan', `perkiraan total ${usd(o.ai_cost_usd)}`)}</div>
        ${card('Rincian harian', table([...o.daily].reverse(), [{ h: 'Tanggal', f: (d) => new Date(d.date + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }, { h: 'Pesan masuk', f: (d) => num(d.in), cls: 'num' }, { h: 'Dijawab AI', f: (d) => num(d.ai), cls: 'num' }, { h: 'Dijawab tim', f: (d) => num(d.human), cls: 'num' }, { h: 'Reservasi', f: (d) => num(d.reservations), cls: 'num' }, { h: 'Biaya AI', f: (d) => usd(d.cost_usd), cls: 'num' }]))}
        ${card('Alasan diserahkan ke admin', reasons(o.handover_reasons))}<p class="small muted">Percakapan uji coba tidak dihitung, kecuali pada biaya AI. Biaya AI adalah perkiraan; tagihan resmi ada di Claude Console.</p>`; };
    $('[data-days]', el).onchange = () => run(null, load);
    $('[data-csv]', el).onclick = () => { const csv = 'tanggal,pesan_masuk,dijawab_ai,dijawab_tim,reservasi,biaya_ai_usd\n' + o.daily.map((d) => [d.date, d.in, d.ai, d.human, d.reservations, d.cost_usd].join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `venovia-ai-${todayISO()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    await load();
  },
};

const stateBadge = (c) => (c.needs_human ? '<span class="badge bad">Menunggu admin</span>' : c.handler === 'human' ? `<span class="badge">Tim${c.assigned ? ': ' + esc(c.assigned) : ''}</span>` : c.ai_enabled ? '<span class="badge sky">AI</span>' : '<span class="badge warn">AI dimatikan</span>');
const bubbles = (ms) => ms.map((m) => `<div class="msg ${m.direction === 'out' ? 'out' : ''} ${['admin', 'app'].includes(m.sender) ? 'team' : m.sender === 'system' ? 'system' : ''}">${esc((m.body || '').replaceAll('{{pass_link}}', '(tautan QR pelanggan)') || `[${MEDIA[m.type] || 'Pesan tanpa teks'}]`)}<small>${m.direction === 'out' ? `${esc(m.admin_name || SENDER[m.sender])} · ` : ''}${fmtDT(m.created_at)}${m.direction === 'out' && STATUS[m.status] ? ` · <span class="${m.status === 'failed' ? 'fail' : ''}">${STATUS[m.status]}${m.status === 'failed' && m.error ? ': ' + esc(m.error) : ''}</span>` : ''}</small></div>`).join('');
const reasons = (r) => { const max = Math.max(1, ...r.map((x) => x.n)); return r.length ? `<div class="bars">${r.map((x) => `<div class="b"><span class="row between small"><span class="grow">${esc(human(x.reason))}</span><b>${x.n}</b></span><span class="t" style="width:${x.n / max * 100}%"></span></div>`).join('')}</div>` : '<p class="small muted">Belum ada percakapan yang diserahkan.</p>'; };

// Formulir ubah data: hanya isian yang berubah yang dikirim; perubahan tercatat di log audit
function edit(kind, row, title, fields, done) {
  const m = modal(`<h2>${esc(title)}</h2>${form(fields, row, { submit: 'Simpan' })}<button class="btn" type="button" data-close style="justify-self:start">Batal</button>`), f = $('form', m.el);
  f.onsubmit = (e) => { e.preventDefault(); let bad = false; $$('[data-req]', f).forEach((i) => { const x = i.value.trim() === ''; i.closest('.field').querySelector('.err').textContent = x ? 'Wajib diisi' : ''; bad ||= x; }); if (bad) return;
    const v = values(f), patch = Object.fromEntries(Object.entries(v).filter(([k, x]) => String(x ?? '') !== String(row[k] ?? ''))); if (!Object.keys(patch).length) return m.close();
    run($('[type=submit]', f), async () => { await rpc('ops_update', { p_kind: kind, p_id: row.id, p_patch: patch }); m.close(); toast('Tersimpan. Website dan AI langsung memakai data baru.'); await done(); }); };
}
async function listing(el, kind) {
  const club = kind === 'club', can = has('moderator');
  const load = async () => { const rows = await rpc('ops_listing', { p_kind: kind });
    el.innerHTML = card(club ? 'Klub' : 'Venue', table(rows, [{ h: 'Nama', f: (r) => `<b>${esc(r.name)}</b>${demo(r.is_demo)}<br><span class="muted">${esc([r.area, r.city].filter(Boolean).join(', '))}</span>` }, { h: 'Status', f: (r) => badge(LISTING_STATUS, r.status) },
      ...(club ? [{ h: 'Meja aktif', f: (r) => r.tables, cls: 'num' }, { h: 'Buka berikutnya', f: (r) => (r.next_session ? new Date(r.next_session + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Belum ada jadwal') }] : [{ h: 'Ruang dan harga', f: (r) => r.spaces.map((s) => `<div class="row" style="margin-bottom:6px"><span class="grow">${esc(s.name)}<br><span class="muted">${[s.price_per_hour && money(s.price_per_hour) + ' per jam', s.price_per_day && money(s.price_per_day) + ' per hari'].filter(Boolean).join(', ') || 'Belum ada harga'}</span></span>${can ? `<button class="btn btn-sm" type="button" data-space="${s.id}">Ubah harga</button>` : ''}</div>`).join('') || '–' }]),
      { h: '', f: (r) => `<div class="btn-row">${can ? `<button class="btn btn-sm" type="button" data-edit="${r.id}">Ubah data</button>` : ''}${club ? `<a class="btn btn-sm" href="#meja/${r.id}">Meja dan harga</a>` : ''}</div>` }], 'Belum ada data.')) + `<p class="small muted">Tayang, tolak, dan verifikasi mitra ada di <a href="${url('admin/')}#listing">konsol admin</a>.</p>`;
    const base = [field('name', 'Nama', 'text', { req: 1, full: true }), field('area', 'Area', 'text'), field('address', 'Alamat', 'text'), field('description', 'Deskripsi', 'textarea', { full: true, rows: 4 }), field('cancellation_policy', 'Kebijakan pembatalan', 'textarea', { full: true })];
    $$('[data-edit]', el).forEach((b) => { b.onclick = () => { const r = rows.find((x) => x.id === b.dataset.edit); edit(kind, r, r.name, club ? [...base, field('dress_code', 'Dress code', 'text'), field('min_age', 'Usia minimum', 'number', { attrs: 'min="0"' }), field('hold_minutes', 'Waktu bayar deposit (menit)', 'number', { req: 1, attrs: 'min="1"' })] : [...base, field('response_time', 'Waktu respons', 'text')], load); }; });
    $$('[data-space]', el).forEach((b) => { b.onclick = () => { const s = rows.flatMap((r) => r.spaces).find((x) => x.id === b.dataset.space); edit('space', s, s.name, [field('price_per_hour', 'Harga per jam (Rp)', 'number', { attrs: 'min="0" step="1000"' }), field('price_per_day', 'Harga per hari (Rp)', 'number', { attrs: 'min="0" step="1000"' }), field('min_hours', 'Minimum jam', 'number', { attrs: 'min="1"' }), field('deposit_pct', 'Deposit (%)', 'number', { attrs: 'min="0" max="100"' }), field('capacity_seated', 'Kapasitas duduk', 'number', { attrs: 'min="0"' }), field('capacity_standing', 'Kapasitas berdiri', 'number', { attrs: 'min="0"' }), field('is_active', 'Ruang aktif', 'checkbox')], load); }; }); };
  await load();
}
