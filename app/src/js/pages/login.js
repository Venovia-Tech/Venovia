// Halaman Masuk / Daftar.
// Mode demo (tanpa backend): daftar akses awal saja, tidak ada akun sungguhan.
// Mode live (Supabase terkonfigurasi): masuk, daftar + verifikasi email, lupa/ganti kata sandi, keluar.
import { $, esc, todayISO, refCode, store, fmtDate, params, url } from '../core/util.js';
import { validate, formData, modal, demoNote, toast } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';

const f = $('[data-auth]');

if (CONFIG.live) {
  initLive();
} else if (CONFIG.waitlistUrl) {
  f.outerHTML = `<a class="btn btn-primary" href="${esc(CONFIG.waitlistUrl)}" target="_blank" rel="noopener">Daftar akses awal</a>`;
} else {
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(f)) return;
    const d = formData(f);
    store.addActivity({ type: 'kontak', code: refCode('VAW'), title: 'Daftar akun (akses awal)', detail: `${d.email} · ${fmtDate(todayISO())}`, link: '', status: 'Demo — belum dikirim' });
    modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Terima kasih, ${esc(d.name)} (demo)</h2>
      <p class="muted">Pada versi live, kami mengirim tautan aktivasi akun ke ${esc(d.email)}.</p>
      ${demoNote('Pendaftaran ini')}<button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
    f.reset();
  });
}

// ---------------------------------------------------------------- live
async function initLive() {
  const be = await import('../core/backend.js');
  const card = f.closest('.auth-card');
  const p = params();
  // Hanya terima tujuan internal (cegah open redirect)
  const next = /^[a-z0-9-]+\/[^:]*$/i.test(p.next || '') && !p.next.startsWith('/') ? p.next : 'saya/';
  const goNext = () => location.assign(url(next));

  const field = (id, label, type, name, extra = '') =>
    `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" name="${name}" type="${type}" ${extra}><span class="err"></span></div>`;
  const pw = (id, label, name, ac) => field(id, label, 'password', name, `autocomplete="${ac}" minlength="8" data-req="Isi kata sandi (min. 8 karakter)"`);
  const email = field('a-email', 'Email', 'email', 'email', 'autocomplete="email" data-req="Isi email"');

  const VIEWS = {
    masuk: () => `<h1 style="font-size:clamp(1.8rem,3.4vw,2.4rem)">Masuk</h1>
      ${tabs('masuk')}
      <form class="stack" data-live-form="masuk" novalidate style="gap:12px">${email}${pw('a-pw', 'Kata sandi', 'password', 'current-password')}
        <button class="btn btn-primary btn-block" type="submit">Masuk</button></form>
      <p class="small"><a class="link" href="?mode=lupa">Lupa kata sandi?</a></p>`,
    daftar: () => `<h1 style="font-size:clamp(1.8rem,3.4vw,2.4rem)">Buat akun</h1>
      ${tabs('daftar')}
      <form class="stack" data-live-form="daftar" novalidate style="gap:12px">
        ${field('a-name', 'Nama lengkap', 'text', 'name', 'autocomplete="name" maxlength="120" data-req="Isi nama"')}${email}
        ${pw('a-pw', 'Kata sandi (min. 8 karakter)', 'password', 'new-password')}
        <label class="check"><input type="checkbox" name="agree" data-req="Setujui syarat untuk lanjut"><span>Saya setuju dengan <a class="link" href="${url('syarat/')}" target="_blank" rel="noopener">syarat layanan</a> dan <a class="link" href="${url('privasi/')}" target="_blank" rel="noopener">kebijakan privasi</a> VENOVIA.<span class="err" style="display:block"></span></span></label>
        <button class="btn btn-primary btn-block" type="submit">Daftar</button></form>
      <p class="xs muted">Kami mengirim tautan verifikasi ke email kamu. Akun aktif setelah email diverifikasi.</p>`,
    lupa: () => `<h1 style="font-size:clamp(1.8rem,3.4vw,2.4rem)">Lupa kata sandi</h1>
      <p class="muted small">Masukkan email akunmu. Kami kirim tautan untuk membuat kata sandi baru.</p>
      <form class="stack" data-live-form="lupa" novalidate style="gap:12px">${email}<button class="btn btn-primary btn-block" type="submit">Kirim tautan</button></form>
      <p class="small"><a class="link" href="./">Kembali ke halaman masuk</a></p>`,
    reset: () => `<h1 style="font-size:clamp(1.8rem,3.4vw,2.4rem)">Buat kata sandi baru</h1>
      <form class="stack" data-live-form="reset" novalidate style="gap:12px">${pw('a-pw', 'Kata sandi baru', 'password', 'new-password')}${pw('a-pw2', 'Ulangi kata sandi baru', 'password2', 'new-password')}
        <button class="btn btn-primary btn-block" type="submit">Simpan kata sandi</button></form>`,
    masukSudah: (u) => `<h1 style="font-size:clamp(1.8rem,3.4vw,2.4rem)">Kamu sudah masuk</h1>
      <p class="muted">Masuk sebagai <b>${esc(u.email)}</b>.</p>
      <div class="row"><a class="btn btn-primary" href="${url('saya/')}">Buka akun saya</a><button class="btn btn-ghost" type="button" data-logout>Keluar</button></div>`,
  };
  function tabs(active) {
    return `<div class="row" role="tablist" style="gap:8px">${[['masuk', 'Masuk', './'], ['daftar', 'Daftar', '?mode=daftar']]
      .map(([id, l, h]) => `<a class="chip" role="tab" aria-selected="${id === active}" aria-pressed="${id === active}" href="${h}${p.next ? (h.includes('?') ? '&' : '?') + 'next=' + encodeURIComponent(p.next) : ''}">${l}</a>`).join('')}</div>`;
  }

  const status = (kind, html) => { const n = $('[data-live-status]', card); n.className = `notice ${kind}`; n.innerHTML = html; n.hidden = false; };
  const busy = (form, on) => { const b = $('button[type=submit]', form); if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); } };

  function paint(view, arg) {
    card.innerHTML = `<div class="notice" data-live-status hidden role="status"></div>${VIEWS[view](arg)}`;
    card.style.gap = '16px';
  }

  const mode = p.mode || '';
  const user = await be.getUser();
  if (mode === 'reset') {
    // Tautan dari email reset membuat sesi pemulihan (detectSessionInUrl)
    paint('reset');
    if (!user && !location.hash.includes('access_token') && !p.code) status('warn', 'Tautan reset tidak valid atau sudah kedaluwarsa. <a class="link" href="?mode=lupa">Minta tautan baru</a>.');
  } else if (user) {
    paint('masukSudah', user);
    if (mode === 'verified') status('ok', 'Email terverifikasi. Akunmu sudah aktif.');
  } else {
    paint(mode === 'daftar' ? 'daftar' : mode === 'lupa' ? 'lupa' : 'masuk');
    if (mode === 'verified') status('info', 'Email terverifikasi. Silakan masuk.');
    if (p.next) status('info', 'Silakan masuk untuk melanjutkan.');
  }

  card.addEventListener('click', async (e) => {
    if (e.target.closest('[data-logout]')) { await be.signOut(); toast('Kamu sudah keluar'); location.assign(url('masuk/')); }
    if (e.target.closest('[data-resend]')) {
      try { await be.resendVerification(e.target.closest('[data-resend]').dataset.resend); toast('Email verifikasi dikirim ulang'); }
      catch (err) { status('warn', esc(be.friendlyError(err))); }
    }
  });

  card.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-live-form]');
    if (!form) return;
    e.preventDefault();
    if (!validate(form)) return;
    const d = formData(form);
    const kind = form.dataset.liveForm;
    if ((kind === 'daftar' || kind === 'reset') && d.password.length < 8) return status('warn', 'Kata sandi minimal 8 karakter.');
    if (kind === 'reset' && d.password !== d.password2) return status('warn', 'Kedua kata sandi tidak sama.');
    busy(form, true);
    try {
      if (kind === 'masuk') {
        await be.signIn({ email: d.email.trim(), password: d.password });
        goNext();
      } else if (kind === 'daftar') {
        const r = await be.signUp({ email: d.email.trim(), password: d.password, fullName: d.name.trim() });
        if (r.session) return goNext(); // proyek tanpa verifikasi email
        paint('masuk');
        status('ok', `Cek email <b>${esc(d.email.trim())}</b> untuk tautan verifikasi, lalu masuk di sini. Tidak menerima email? <button class="link" type="button" data-resend="${esc(d.email.trim())}">Kirim ulang</button>`);
      } else if (kind === 'lupa') {
        await be.requestPasswordReset(d.email.trim());
        status('ok', 'Jika email itu terdaftar, tautan reset sudah kami kirim. Cek kotak masuk atau folder spam.');
        form.reset();
      } else if (kind === 'reset') {
        await be.updatePassword(d.password);
        toast('Kata sandi baru tersimpan');
        location.assign(url('saya/'));
      }
    } catch (err) {
      const msg = be.friendlyError(err);
      status('warn', esc(msg) + (/belum diverifikasi/.test(msg) ? ` <button class="link" type="button" data-resend="${esc(d.email?.trim() || '')}">Kirim ulang verifikasi</button>` : ''));
    } finally {
      busy(form, false);
    }
  });
}
