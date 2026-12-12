import { esc, img, url, rupiahShort, num, fmtDate, dateParts, store } from '../core/util.js';
import { ICON } from '../core/icons.js';
import { venueTypeLabel } from '../data/venues.js';
import { clubTypeLabel, TABLE_CATS } from '../data/clubs.js';
import { eventCatLabel, minTicket } from '../data/events.js';

const favBtn = (id, label) =>
  `<button class="fav" data-id="${esc(id)}" aria-pressed="${store.isFav(id)}" aria-label="Simpan ${esc(label)} ke favorit">${ICON.heart}</button>`;

const picture = (name, alt, eager = false) =>
  `<img src="${img(name, 'sm')}" srcset="${img(name, 'sm')} 640w, ${img(name)} 1280w" sizes="(max-width: 640px) 90vw, (max-width: 960px) 45vw, 25vw" alt="${esc(alt)}" ${eager ? '' : 'loading="lazy"'} decoding="async" width="640" height="480">`;

export function venueCard(v) {
  return `<a class="card reveal" href="${url('venue/detail.html?id=' + v.id)}">
    <div class="media">${picture(v.img, v.name)}
      <div class="tl"><span class="badge light">${esc(venueTypeLabel(v.type))}</span>${v.pov ? '<span class="badge pov">POV 3D</span>' : ''}</div>
      <div class="tr">${favBtn(v.id, v.name)}</div>
    </div>
    <div class="body">
      <div class="title">${esc(v.name)}</div>
      <div class="meta"><span>${esc(v.area)}</span></div>
      <div class="meta"><span>${num(v.seated)}–${num(v.standing)} tamu</span><span class="dot">Balas ${esc(v.response)}</span></div>
      <div class="price">mulai <b>${rupiahShort(v.priceFrom)}</b> <span class="muted small">${esc(v.priceUnit)}</span></div>
    </div>
  </a>`;
}

export function clubCard(c, { extra = '', query = '' } = {}) {
  return `<a class="card reveal" href="${url('meja/detail.html?id=' + c.id + query)}">
    <div class="media">${picture(c.img, c.name)}
      <div class="tl"><span class="badge light">${esc(clubTypeLabel(c.type))}</span><span class="badge pov">Denah + POV</span></div>
      <div class="tr">${favBtn(c.id, c.name)}</div>
    </div>
    <div class="body">
      <div class="title">${esc(c.name)}</div>
      <div class="meta"><span>${esc(c.area)}</span></div>
      <div class="meta"><span>${esc(c.music)}</span><span class="dot">${esc(c.days)}</span></div>
      <div class="price">Meja mulai <b>${rupiahShort(c.minFrom)}</b> <span class="muted small">min. spend</span></div>${extra}
    </div>
  </a>`;
}

// Kartu meja unggulan (homepage)
export function tableCard(c, t) {
  const cat = TABLE_CATS[t.cat];
  return `<a class="card reveal" href="${url('meja/detail.html?id=' + c.id + '&table=' + t.id)}">
    <div class="media">${picture(c.img, c.name)}
      <div class="tl"><span class="badge vip">${esc(cat.label)} · ${esc(t.id)}</span></div>
      <div class="bl"><span class="badge pov">Lihat dari meja ini</span></div>
    </div>
    <div class="body">
      <div class="title">${esc(c.name)}</div>
      <div class="meta"><span>${esc(c.city)}</span><span class="dot">s/d ${t.cap} orang</span></div>
      <div class="price">Min. spend <b>${rupiahShort(t.min)}</b></div>
    </div>
  </a>`;
}

export function eventCard(e) {
  const d = dateParts(e.date);
  return `<a class="card reveal" href="${url('acara/detail.html?id=' + e.id)}">
    <div class="media">${picture(e.img, e.title)}
      <div class="tl"><span class="badge light">${esc(eventCatLabel(e.cat))}</span></div>
      ${e.seatmap ? '<div class="br"><span class="badge pov">Lihat dari kursi</span></div>' : ''}
      <div class="tr">${favBtn(e.id, e.title)}</div>
      <div class="bl"><span class="badge light" style="height:auto;padding:6px 10px;display:grid;text-align:center;line-height:1.1"><b style="font-size:1.1rem">${d.d}</b><span style="font-size:.66rem">${d.m}</span></span></div>
    </div>
    <div class="body">
      <div class="title">${esc(e.title)}</div>
      <div class="meta"><span>${fmtDate(e.date)} · ${esc(e.time)}</span></div>
      <div class="meta"><span>${esc(e.venue)}, ${esc(e.city)}</span></div>
      <div class="price">mulai <b>${rupiahShort(minTicket(e))}</b></div>
    </div>
  </a>`;
}

export const emptyState = (msg, resetLabel = 'Reset filter') =>
  `<div class="empty"><div style="width:48px;height:48px;color:var(--muted)">${ICON.search}</div><b>${esc(msg)}</b><p class="small">Coba ubah kota, tanggal, atau jumlah tamu.</p><button class="btn btn-ghost btn-sm" data-reset>${esc(resetLabel)}</button></div>`;
