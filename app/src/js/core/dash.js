// Komponen kecil untuk dashboard mitra & admin (tabel, formulir, KPI, status).
import { esc, rupiah } from './util.js';

export const fmtDT = (ts) => (ts ? new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) : '–');
export const fmtD = (ts) => (ts ? new Date(ts).toLocaleDateString('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' }) : '–');
export const money = (n) => rupiah(Number(n || 0));

export const BOOKING_STATUS = {
  draft: ['', 'Draf'], pending: ['warn', 'Menunggu persetujuan'], held: ['warn', 'Ditahan'], awaiting_payment: ['warn', 'Menunggu bayar'],
  confirmed: ['ok', 'Terkonfirmasi'], cancelled: ['', 'Dibatalkan'], expired: ['', 'Kedaluwarsa'], completed: ['ok', 'Selesai'], refunded: ['', 'Dikembalikan'],
};
export const LISTING_STATUS = { draft: ['', 'Draf'], pending_review: ['warn', 'Ditinjau tim'], published: ['ok', 'Tayang'], rejected: ['warn', 'Ditolak'], archived: ['', 'Diarsipkan'] };
export const PARTNER_STATUS = { draft: ['', 'Draf'], submitted: ['warn', 'Menunggu verifikasi'], verified: ['ok', 'Terverifikasi'], rejected: ['warn', 'Ditolak'], suspended: ['warn', 'Ditangguhkan'] };
export const PILLAR_LABEL = { venue_rental: 'Sewa venue', table_reservation: 'Meja & VIP', event_ticket: 'Tiket acara' };
export const badge = (map, v) => { const [c, l] = map[v] || ['', v]; return `<span class="badge ${c}">${esc(l)}</span>`; };

export const kpis = (items) => `<div class="kpis">${items.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${esc(l)}</span></div>`).join('')}</div>`;

// cols: [{ h, f: (row) => html, cls }]
export function table(rows, cols, empty = 'Belum ada data.') {
  if (!rows?.length) return `<p class="muted small">${esc(empty)}</p>`;
  return `<div class="dtable-wrap"><table class="dtable"><thead><tr>${cols.map((c) => `<th class="${c.cls || ''}">${esc(c.h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.cls || ''}">${c.f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// fields: [{ n, l, t:'text'|'number'|'select'|'textarea'|'date'|'datetime-local'|'time'|'checkbox', o:[[v,l]], req, full, attrs, hint }]
export function form(fields, values = {}, { submit = 'Simpan', attrs = '' } = {}) {
  const inp = (f) => {
    const v = values[f.n] ?? f.d ?? '';
    const id = 'f-' + f.n + '-' + Math.random().toString(36).slice(2, 6);
    const req = f.req ? `data-req="Wajib diisi"` : '';
    let el;
    if (f.t === 'select') el = `<select class="input" id="${id}" name="${f.n}" ${req} ${f.attrs || ''}>${(f.o || []).map(([ov, ol]) => `<option value="${esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
    else if (f.t === 'textarea') el = `<textarea class="input" id="${id}" name="${f.n}" rows="${f.rows || 3}" ${req} ${f.attrs || ''}>${esc(v)}</textarea>`;
    else if (f.t === 'checkbox') return `<label class="check ${f.full ? 'full' : ''}"><input type="checkbox" name="${f.n}"${v ? ' checked' : ''} ${f.attrs || ''}><span>${esc(f.l)}</span></label>`;
    else el = `<input class="input" id="${id}" name="${f.n}" type="${f.t || 'text'}" value="${esc(v)}" ${req} ${f.attrs || ''}>`;
    return `<div class="field ${f.full ? 'full' : ''}"><label for="${id}">${esc(f.l)}</label>${el}${f.hint ? `<span class="xs muted">${esc(f.hint)}</span>` : ''}<span class="err"></span></div>`;
  };
  return `<form class="stack" novalidate ${attrs} style="gap:14px"><div class="dform">${fields.map(inp).join('')}</div><div class="btn-row"><button class="btn btn-primary" type="submit">${esc(submit)}</button></div></form>`;
}

// Ambil nilai formulir dengan tipe yang benar
export function values(formEl) {
  const out = {};
  for (const el of formEl.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'number') out[el.name] = el.value === '' ? null : Number(el.value);
    else out[el.name] = el.value.trim() === '' ? null : el.value.trim();
  }
  return out;
}

export const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export const errMsg = (err) => {
  const m = String(err?.message || err || '');
  if (/duplicate key.*slug/.test(m)) return 'Alamat (slug) sudah dipakai. Ganti sedikit namanya.';
  if (/row-level security|permission denied|FORBIDDEN/.test(m)) return 'Kamu tidak punya akses untuk tindakan ini.';
  if (/terverifikasi/.test(m)) return m;
  if (/check constraint/.test(m)) return 'Ada isian yang tidak valid. Periksa angka dan formatnya.';
  return err?.friendly || m.replace(/^.*?:\s*/, '').slice(0, 160) || 'Terjadi kesalahan.';
};
