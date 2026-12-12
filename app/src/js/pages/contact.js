import { $, esc, params, refCode, store } from '../core/util.js';
import { modal, validate, formData, demoNote } from '../core/ui.js';
import { ICON } from '../core/icons.js';
import { CONFIG } from '../config.js';

const form = $('[data-form]');
const t = params().topik;
if (t && [...form.elements.topic.options].some((o) => o.value === t)) form.elements.topic.value = t;

const direct = [];
if (CONFIG.whatsapp) direct.push(`<a class="btn btn-dark btn-sm" href="https://wa.me/${encodeURIComponent(CONFIG.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>`);
if (CONFIG.email) direct.push(`<a class="btn btn-ghost btn-sm" href="mailto:${encodeURIComponent(CONFIG.email)}">${esc(CONFIG.email)}</a>`);
$('[data-direct]').innerHTML = direct.length ? `<div class="row">${direct.join('')}</div>` : '<p class="xs muted">Nomor WhatsApp dan email resmi belum diisi di pengaturan situs.</p>';

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validate(form)) return;
  const d = formData(form);
  const code = refCode('VCS');
  const label = form.elements.topic.selectedOptions[0].textContent;
  store.addActivity({ type: 'kontak', code, title: `Pesan: ${label}`, detail: d.message.slice(0, 80), link: 'kontak/', status: 'Demo — belum dikirim' });
  modal(`<div class="success-ic">${ICON.check}</div><h2 style="font-size:1.5rem">Pesan tersimpan (demo)</h2>
    <p class="muted">Pada versi live, tim VENOVIA membalas ke ${esc(d.email)}.</p>
    <div><span class="xs muted">Kode referensi</span><br><span class="ref-code">${code}</span></div>
    ${demoNote('Pesan ini')}<button class="btn btn-primary" data-close style="justify-self:start">Tutup</button>`);
  form.reset();
});
