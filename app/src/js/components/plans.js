// Denah meja klub (SVG) & peta kursi acara (SVG). Bisa dipakai keyboard (Tab + Enter).
import { esc, rupiahShort } from '../core/util.js';
import { TABLE_CATS, tableStatus } from '../data/clubs.js';
import { CAT_COLORS, seatSold } from '../data/events.js';
import { seatsFor } from '../data/seat-geometry.js';

const STATUS_LABEL = { open: 'Tersedia', few: 'Hampir penuh', booked: 'Sudah dipesan' };

export function clubPlanSVG(club, date) {
  const p = club.plan;
  const st = p.stage;
  const tables = p.tables.map((t) => {
    const status = tableStatus(club.id, t.id, date);
    const c = TABLE_CATS[t.cat].color;
    const fill = status === 'booked' ? '#d5e1ec' : c;
    const shape = t.r
      ? `<circle cx="${t.x}" cy="${t.y}" r="${t.r}" fill="${fill}" stroke="${status === 'few' ? '#e08a00' : 'rgba(11,58,107,.25)'}" stroke-width="${status === 'few' ? 0.7 : 0.35}"/>`
      : `<rect x="${t.x - t.w / 2}" y="${t.y - t.h / 2}" width="${t.w}" height="${t.h}" rx="1.4" fill="${fill}" stroke="${status === 'few' ? '#e08a00' : 'rgba(11,58,107,.25)'}" stroke-width="${status === 'few' ? 0.7 : 0.35}"/>`;
    const label = `${t.id}, ${TABLE_CATS[t.cat].label}, ${t.cap} orang, min. spend ${rupiahShort(t.min)}, ${STATUS_LABEL[status]}`;
    return `<g class="tbl ${status}" data-id="${t.id}" data-cat="${t.cat}" data-status="${status}" tabindex="${status === 'booked' ? -1 : 0}" role="button" aria-label="${esc(label)}" ${status === 'booked' ? 'aria-disabled="true"' : ''}>
      ${shape}<text x="${t.x}" y="${t.y + 1}" font-size="2.3" text-anchor="middle" fill="${status === 'booked' ? '#6d879f' : '#062a50'}">${t.id}</text></g>`;
  }).join('');
  const zones = p.zones.map((z) => z.bar
    ? `<rect x="${z.x - z.w / 2}" y="${z.y - z.h / 2}" width="${z.w}" height="${z.h}" rx="1" fill="#ffe9c7"/><text x="${z.x}" y="${z.y + 0.8}" font-size="2" text-anchor="middle" fill="#6b4300">${z.label}</text>`
    : z.glass
      ? `<rect x="${z.x - z.w / 2}" y="${z.y - z.h / 2}" width="${z.w}" height="${z.h}" fill="rgba(54,163,255,.25)"/><text x="${z.x}" y="${z.y - 1.6}" font-size="1.8" text-anchor="middle" fill="#0b3a6b">${z.label}</text>`
      : `<rect x="${z.x - z.w / 2}" y="${z.y - z.h / 2}" width="${z.w}" height="${z.h}" rx="2" fill="rgba(22,139,255,.12)" stroke="rgba(54,163,255,.35)" stroke-dasharray="1 1" stroke-width=".3"/><text x="${z.x}" y="${z.y + 0.8}" font-size="2.2" text-anchor="middle" fill="#33597f">${z.label}</text>`).join('');
  return `<svg class="plan-svg" viewBox="0 0 100 72" role="group" aria-label="Denah ${esc(club.name)}">
    <rect x=".5" y=".5" width="99" height="71" rx="3" fill="#f3faff" stroke="#b9d5ea" stroke-width=".3"/>
    <rect x="${st.x - st.w / 2}" y="${st.y - st.h / 2}" width="${st.w}" height="${st.h}" rx="1.5" fill="#bfe4ff" stroke="#5fb4f2" stroke-width=".35"/>
    <text x="${st.x}" y="${st.y + 0.9}" font-size="2.4" text-anchor="middle" fill="#0b3a6b">${st.label}</text>
    ${zones}${tables}
    <g class="cone" style="display:none"><path d="" fill="rgba(229,28,44,.14)" stroke="rgba(229,28,44,.6)" stroke-width=".25"/></g>
  </svg>`;
}

// Menggambar kerucut pandangan dari meja terpilih ke panggung
export function drawCone(svg, from, stage) {
  const g = svg.querySelector('.cone');
  if (!from) { g.style.display = 'none'; return; }
  const sx1 = stage.x - stage.w / 2, sx2 = stage.x + stage.w / 2, sy = stage.y + stage.h / 2;
  g.querySelector('path').setAttribute('d', `M${from.x} ${from.y} L${sx1} ${sy} L${sx2} ${sy} Z`);
  g.style.display = '';
  svg.insertBefore(g, svg.querySelector('.tbl'));
}

export function planLegend() {
  return `<div class="legend">${Object.values(TABLE_CATS).map((c) => `<span><i style="background:${c.color}"></i>${c.label}</span>`).join('')}
    <span><i style="background:#d5e1ec"></i>Sudah dipesan</span><span><i style="background:transparent;border:1.5px solid #e08a00"></i>Hampir penuh</span></div>`;
}

// ---------- Peta kursi acara ----------
export function seatMapSVG(ev, map) {
  const st = map.stage;
  const seats = seatsFor(map);
  const secs = map.sections.map((s) => {
    if (s.ga) {
      return `<g class="ga" data-sec="${s.id}" data-cat="${s.cat}" role="button" tabindex="0" aria-label="${esc(s.label)}"><rect x="${s.x - s.w / 2}" y="${s.y - s.h / 2}" width="${s.w}" height="${s.h}" rx="2" fill="${CAT_COLORS[s.cat]}" opacity=".35" stroke="${CAT_COLORS[s.cat]}" stroke-width=".4"/><text x="${s.x}" y="${s.y + 0.8}" font-size="2.2" text-anchor="middle" fill="#0b3a6b">${s.label}</text></g>`;
    }
    return s.label ? `<text x="${s.x}" y="${s.y + ((s.rows * 1.55) / 2 + 2.4) * (s.y > st.y ? 1 : -1) + (s.y > st.y ? 0 : 0.6)}" font-size="1.9" text-anchor="middle" fill="#33597f">${esc(s.label)}</text>` : '';
  }).join('');
  const seatEls = seats.map((s) => {
    const sold = seatSold(ev.id, s.id);
    return `<circle class="seat${sold ? ' sold' : ''}" cx="${s.x.toFixed(2)}" cy="${s.y.toFixed(2)}" r=".62" fill="${sold ? '#d5e1ec' : CAT_COLORS[s.cat]}" data-id="${s.id}" data-cat="${s.cat}" ${sold ? 'aria-disabled="true"' : ''}><title>${s.id}${sold ? ' · terjual' : ''}</title></circle>`;
  }).join('');
  const stageEl = st.pitch
    ? `<rect x="${st.x - st.w / 2}" y="${st.y - st.h / 2}" width="${st.w}" height="${st.h}" rx="1.5" fill="#1f5a2a" stroke="#cfe" stroke-width=".3"/><line x1="${st.x}" y1="${st.y - st.h / 2}" x2="${st.x}" y2="${st.y + st.h / 2}" stroke="#cfe" stroke-width=".25"/><circle cx="${st.x}" cy="${st.y}" r="3.5" fill="none" stroke="#cfe" stroke-width=".25"/>`
    : `<rect x="${st.x - st.w / 2}" y="${st.y - st.h / 2}" width="${st.w}" height="${st.h}" rx="1.5" fill="#bfe4ff" stroke="#5fb4f2" stroke-width=".35"/>`;
  return `<svg class="plan-svg" viewBox="0 0 100 80" role="group" aria-label="Peta kursi ${esc(ev.venue)}">
    <rect x=".5" y=".5" width="99" height="79" rx="3" fill="#f3faff"/>
    ${stageEl}<text x="${st.x}" y="${st.y + 0.9}" font-size="2.4" text-anchor="middle" fill="#0b3a6b">${st.label}</text>
    ${secs}${seatEls}</svg>`;
}
