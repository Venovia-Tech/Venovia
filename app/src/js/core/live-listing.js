// Mode live: listing mitra yang bukan data demo dimuat dari database (fungsi public_listing),
// lalu diubah ke bentuk data yang sama dengan data demo, supaya halaman detail tetap satu kode.
// Listing dari database TIDAK memakai tur 3D preset (tidak boleh terlihat seperti tampilan asli tempat itu).
import { CONFIG } from '../config.js';
import { VENUES } from '../data/venues.js';
import { CLUBS, DB_CLUBS } from '../data/clubs.js';
import { EVENTS, SEATMAPS, CAT_COLORS, LIVE_TAKEN } from '../data/events.js';

const VENUE_TYPE = { ballroom: 'ballroom', hotel: 'ballroom', convention_hall: 'convention', wedding: 'wedding', stadium: 'stadium', arena: 'stadium', meeting_room: 'corporate', private_space: 'private', outdoor: 'outdoor' };
const FALLBACK_IMG = { venue: 'banquet-hall', club: 'club-main', event: 'arena-concert' };
const PALETTE = ['#2563EB', '#c9a45c', '#36b5a2', '#e0795a', '#8f7cf0', '#38BDF8', '#d16ba5', '#9fb0c6'];
const DAYS = { mon: 'Sen', tue: 'Sel', wed: 'Rab', thu: 'Kam', fri: 'Jum', sat: 'Sab', sun: 'Min' };
const UNIT = { per_event: 'per acara', per_day: 'per hari', per_hour: 'per jam', per_pax: 'per orang' };
const WIB = (ts, o) => new Date(ts).toLocaleString('en-CA', { timeZone: 'Asia/Jakarta', hour12: false, ...o });

const photoList = (d, kind) => {
  const urls = [d.cover_url, ...(Array.isArray(d.photos) ? d.photos.map((p) => (typeof p === 'string' ? p : p?.url)) : [])].filter(Boolean);
  return urls.length ? [...new Set(urls)] : [FALLBACK_IMG[kind]];
};

export function venueFromDb(d) {
  const spaces = d.spaces || [];
  const seated = Math.max(0, ...spaces.map((s) => s.capacity_seated || 0));
  const standing = Math.max(seated, d.capacity_max || 0, ...spaces.map((s) => s.capacity_standing || 0));
  const gallery = photoList(d, 'venue');
  const firstPkg = spaces.flatMap((s) => s.packages || [])[0];
  return {
    id: d.slug, name: d.name, type: VENUE_TYPE[d.category] || 'private', city: d.city_name, area: [d.area, d.city_name].filter(Boolean).join(', '),
    img: gallery[0], gallery, seated, standing, sizeM2: Math.max(0, ...spaces.map((s) => Number(s.size_m2) || 0)) || '–',
    priceFrom: Number(d.price_from || firstPkg?.price || 0), priceUnit: firstPkg ? UNIT[firstPkg.unit] || '' : 'mulai',
    response: d.response_time || '–', pov: null, kinds: d.event_kinds || [], desc: d.description || '', facilities: d.amenities || [],
    layouts: spaces.flatMap((s) => [[s.name, Math.max(s.capacity_seated || 0, s.capacity_standing || 0)], ...((s.layouts || []).map((l) => [`${s.name} · ${l.name}`, l.capacity]))]).filter(([, c]) => c),
    packages: spaces.flatMap((s) => (s.packages || []).map((p) => [`${p.name} (${s.name}, ${UNIT[p.unit] || p.unit})`, Number(p.price)])),
    fromDb: true, status: d.status, partner: d.partner_name, cancellation: d.cancellation_policy,
  };
}

export function clubFromDb(d) {
  const tables = (d.tables || []).map((t) => ({ id: t.code, cat: t.category === 'regular' ? 'reguler' : t.category, x: Number(t.x), y: Number(t.y), w: Number(t.w) || 7, h: Number(t.h) || 5, cap: t.capacity, min: Number(t.min_spend) }));
  const mins = tables.map((t) => t.min).filter((n) => n > 0);
  const sched = d.schedule && typeof d.schedule === 'object' ? Object.entries(d.schedule) : [];
  const first = sched[0]?.[1];
  const gallery = photoList(d, 'club');
  return {
    id: d.slug, name: d.name, type: d.type, city: d.city_name, area: [d.area, d.city_name].filter(Boolean).join(', '), img: gallery[0], gallery,
    base: mins.length ? Math.min(...mins) : 0,
    hours: first ? `${first.open}–${first.close}` : 'Lihat jadwal', days: sched.length ? sched.map(([k]) => DAYS[k] || k).join(', ') : 'Sesuai jadwal sesi',
    music: (d.music || []).join(' · ') || '–', dress: d.dress_code || '–', age: d.min_age ? `${d.min_age}+` : 'Semua umur', desc: d.description || '',
    plan: { stage: { x: 50, y: 6, w: 26, h: 7, label: 'PANGGUNG / DJ' }, zones: [], tables },
    minFrom: mins.length ? Math.min(...mins) : 0, vipFrom: tables.some((t) => t.cat === 'vip') ? Math.min(...tables.filter((t) => t.cat === 'vip').map((t) => t.min)) : 0,
    fromDb: true, status: d.status, partner: d.partner_name,
  };
}

// Susun seksi kursi otomatis di kanvas 100×80: area berdiri di depan panggung, seksi berkursi berbaris di belakangnya.
function buildSeatmap(cats) {
  const GAP = 1.55;
  const sections = [];
  const ga = cats.filter((c) => !c.sections.length);
  ga.forEach((c, i) => sections.push({ id: 'GA' + (i + 1), cat: c.key, ga: true, x: (100 / (ga.length + 1)) * (i + 1), y: 18, w: Math.min(36, 80 / ga.length), h: 8, label: c.name.toUpperCase().slice(0, 28) }));
  let x = 4, y = ga.length ? 28 : 18, rowH = 0;
  for (const c of cats) for (const s of c.sections) {
    const w = (s.cols - 1) * GAP, h = (s.rows - 1) * GAP;
    if (x + w > 96 && x > 4) { x = 4; y += rowH + 6; rowH = 0; }
    sections.push({ id: s.section, cat: c.key, x: x + w / 2, y: y + h / 2, rows: s.rows, cols: s.cols, label: `${c.name} · ${s.section}` });
    x += w + 5; rowH = Math.max(rowH, h);
  }
  return { stage: { x: 50, y: 6, w: 34, h: 7, label: 'PANGGUNG' }, sections };
}

export function eventFromDb(d) {
  const cats = (d.categories || []).map((c, i) => ({ ...c, key: 'k' + i }));
  cats.forEach((c, i) => { CAT_COLORS[c.key] = c.color || PALETTE[i % PALETTE.length]; });
  const seated = cats.some((c) => c.sections.length);
  LIVE_TAKEN.set(d.slug, new Set()); // tanpa simulasi kursi terjual; status asli dimuat event_live
  const mapKey = 'db:' + d.slug;
  if (seated) SEATMAPS[mapKey] = buildSeatmap(cats);
  const gallery = photoList(d, 'event');
  return {
    id: d.slug, title: d.title, cat: d.category, artist: (d.lineup || []).join(', ') || d.partner_name, city: d.city_name, venue: d.venue_name,
    date: WIB(d.starts_at, { year: 'numeric', month: '2-digit', day: '2-digit' }),
    time: WIB(d.starts_at, { hour: '2-digit', minute: '2-digit' }).replace(':', '.'),
    img: gallery[0], gallery, organizer: d.partner_name, seatmap: seated ? mapKey : null, pov: null, desc: d.description || '',
    tickets: Object.fromEntries(cats.map((c) => [c.key, [c.name, Number(c.price)]])),
    fromDb: true, status: d.status, cancellation: d.cancellation_policy,
  };
}

const ADAPT = { venue: [VENUES, venueFromDb], club: [CLUBS, clubFromDb], event: [EVENTS, eventFromDb] };

// Pastikan listing dengan slug ini ada di daftar data halaman. Mengembalikan objek bila dimuat dari database.
export async function ensureListing(kind, slug) {
  if (!CONFIG.live || !slug) return null;
  const [list, adapt] = ADAPT[kind];
  if (list.some((x) => x.id === slug)) return null;
  try {
    const { rpc } = await import('./backend.js');
    const d = await rpc('public_listing', { p_kind: kind, p_slug: slug });
    if (!d) return null;
    const item = adapt(d);
    if (kind === 'club') DB_CLUBS.add(item.id);
    list.unshift(item);
    return item;
  } catch { return null; }
}
