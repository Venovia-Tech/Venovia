// Pemilih tanggal berbahasa Indonesia, menggantikan tampilan <input type="date"> bawaan browser
// (yang formatnya ikut bahasa perangkat, mis. "mm/dd/yyyy"). Input asli tetap ada (tersembunyi)
// sehingga form, validasi, dan URL tetap memakai nilai ISO "YYYY-MM-DD".
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = (s || '').split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };
const label = (s) => { const d = parse(s); return d ? d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

let openPop = null;
const closeOpen = () => { openPop?.close(); };
addEventListener('click', (e) => { if (openPop && !openPop.root.contains(e.target)) closeOpen(); });

export function enhanceDate(input) {
  if (input.dataset.dp) return;
  input.dataset.dp = '1';
  const placeholder = input.getAttribute('placeholder') || 'Pilih tanggal';
  const root = document.createElement('div');
  root.className = 'dp';
  input.parentNode.insertBefore(root, input);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `dp-btn ${input.className}`;
  btn.setAttribute('aria-haspopup', 'dialog');
  if (input.id) { btn.id = input.id + '-dp'; document.querySelector(`label[for="${input.id}"]`)?.setAttribute('for', btn.id); }
  root.append(btn, input);
  input.classList.add('dp-native');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');

  const refresh = () => {
    const v = valueDesc.get.call(input);
    btn.textContent = v ? label(v) : placeholder;
    btn.classList.toggle('empty', !v);
    btn.setAttribute('aria-invalid', input.getAttribute('aria-invalid') || 'false');
  };
  // nilai yang diubah lewat kode juga memperbarui label
  Object.defineProperty(input, 'value', { get() { return valueDesc.get.call(this); }, set(v) { valueDesc.set.call(this, v); refresh(); }, configurable: true });
  input.form?.addEventListener('reset', () => setTimeout(refresh));
  new MutationObserver(refresh).observe(input, { attributes: true, attributeFilter: ['aria-invalid'] });
  refresh();

  let pop = null, view = null;
  const set = (v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const render = (focusIso) => {
    const min = input.min || '';
    const sel = input.value;
    const y = view.getFullYear(), m = view.getMonth();
    const first = (new Date(y, m, 1).getDay() + 6) % 7; // Senin = 0
    const days = new Date(y, m + 1, 0).getDate();
    const today = iso(new Date());
    const prevDisabled = min && iso(new Date(y, m, 0)) < min;
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const v = `${y}-${pad(m + 1)}-${pad(d)}`;
      const dis = min && v < min;
      cells += `<button type="button" data-v="${v}" ${dis ? 'disabled' : ''} class="${v === sel ? 'sel' : ''}${v === today ? ' today' : ''}" aria-label="${label(v)}" ${v === sel ? 'aria-pressed="true"' : ''} tabindex="-1">${d}</button>`;
    }
    pop.innerHTML = `<div class="dp-head"><button type="button" data-nav="-1" aria-label="Bulan sebelumnya" ${prevDisabled ? 'disabled' : ''}>‹</button><b>${BULAN[m]} ${y}</b><button type="button" data-nav="1" aria-label="Bulan berikutnya">›</button></div>
      <div class="dp-grid dp-week">${HARI.map((h) => `<span>${h}</span>`).join('')}</div><div class="dp-grid" role="grid">${cells}</div>`;
    const target = pop.querySelector(`[data-v="${focusIso}"]:not([disabled])`) || pop.querySelector('.sel:not([disabled])') || pop.querySelector('[data-v]:not([disabled])');
    if (target) { target.tabIndex = 0; if (focusIso) target.focus(); }
  };
  const close = (focusBtn) => { pop?.remove(); pop = null; btn.setAttribute('aria-expanded', 'false'); if (openPop?.root === root) openPop = null; if (focusBtn) btn.focus(); };
  const open = () => {
    closeOpen();
    pop = document.createElement('div');
    pop.className = 'dp-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Pilih tanggal');
    root.append(pop);
    view = parse(input.value) || parse(input.min) || new Date();
    view = new Date(view.getFullYear(), view.getMonth(), 1);
    render(input.value || input.min || iso(new Date()));
    btn.setAttribute('aria-expanded', 'true');
    openPop = { root, close: () => close(false) };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const nav = e.target.closest('[data-nav]');
      if (nav) { view = new Date(view.getFullYear(), view.getMonth() + Number(nav.dataset.nav), 1); render(); return; }
      const day = e.target.closest('[data-v]');
      if (day && !day.disabled) { set(day.dataset.v); close(true); }
    });
    pop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(true); return; }
      const cur = e.target.closest('[data-v]');
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (!cur || !step) return;
      e.preventDefault();
      const d = parse(cur.dataset.v); d.setDate(d.getDate() + step);
      if (d.getMonth() !== view.getMonth()) view = new Date(d.getFullYear(), d.getMonth(), 1);
      render(iso(d));
    });
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); pop ? close(false) : open(); });
  return { refresh };
}

export const enhanceAllDates = (root = document) => root.querySelectorAll('input[type=date]').forEach(enhanceDate);
