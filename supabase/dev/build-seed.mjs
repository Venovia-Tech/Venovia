// Membangkitkan supabase/dev/seed-dev.sql dari data demo situs (app/src/js/data/*).
// Satu sumber kebenaran: listing demo di situs = listing demo di database dev.
// HANYA untuk database pengembangan/staging. Semua baris diberi is_demo = true.
// Jalankan: node supabase/dev/build-seed.mjs
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const data = resolve(here, '../../app/src/js/data');
const { VENUES } = await import(`${data}/venues.js`);
const { CLUBS } = await import(`${data}/clubs.js`);
const { EVENTS, SEATMAPS } = await import(`${data}/events.js`);
const { seatsFor } = await import(`${data}/seat-geometry.js`);

// UUID deterministik (stabil antar-build) dari sebuah kunci teks
const uid = (key) => {
  const h = createHash('sha1').update('venovia-dev:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const arr = (a) => `array[${a.map(q).join(',')}]::text[]`;
const js = (o) => `${q(JSON.stringify(o))}::jsonb`;
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const city = (c) => slug(c);
const photo = (n) => `img/${n}.webp`;

const out = [];
const line = (s) => out.push(s);
line('-- DIBANGKITKAN OTOMATIS oleh supabase/dev/build-seed.mjs — JANGAN diedit manual.');
line('-- DATA CONTOH (fiktif) untuk pengembangan. JANGAN dijalankan di database produksi yang berisi data nyata.');
line('-- Tanggal sesi & acara dihitung relatif terhadap hari ini saat seed dijalankan (sesi & acara).');
line('begin;');
line("set local venovia.trusted = 'on';");

// ---------- Mitra demo ----------
const partners = new Map();
const partner = (key, name, type, cityName) => {
  if (!partners.has(key)) {
    const id = uid('partner:' + key);
    partners.set(key, id);
    line(`insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values (${q(id)}, ${q(type)}, ${q(name)}, ${q(name + ' (demo)')}, ${q(slug('demo-' + key))}, ${q(city(cityName))}, 'verified', now()) on conflict (id) do nothing;`);
  }
  return partners.get(key);
};

// ---------- Venue ----------
const VTYPE = { ballroom: 'ballroom', convention: 'convention_hall', wedding: 'wedding', corporate: 'meeting_room', stadium: 'stadium', private: 'private_space', outdoor: 'outdoor' };
for (const v of VENUES) {
  const pid = partner('venue:' + v.id, v.name, v.type === 'ballroom' ? 'ballroom' : 'venue_owner', v.city);
  const vid = uid('venue:' + v.id), sid = uid('space:' + v.id);
  line(`insert into public.venues (id, partner_id, slug, name, category, city_id, area, description, amenities, event_kinds, cover_url, photos, capacity_max, price_from, response_time, status, is_featured, is_demo, cancellation_policy) values (${q(vid)}, ${q(pid)}, ${q(v.id)}, ${q(v.name)}, ${q(VTYPE[v.type])}, ${q(city(v.city))}, ${q(v.area)}, ${q(v.desc)}, ${arr(v.facilities)}, ${arr(v.kinds)}, ${q(photo(v.img))}, ${js(v.gallery.map(photo))}, ${Math.max(v.seated, v.standing)}, ${v.priceFrom}, ${q(v.response)}, 'published', true, true, 'Deposit tidak dapat dikembalikan bila dibatalkan < 30 hari sebelum acara (contoh kebijakan demo).') on conflict (id) do nothing;`);
  const dayPrice = v.packages[0][1];
  const hourly = ['corporate', 'private'].includes(v.type) ? Math.round(dayPrice / 8 / 50000) * 50000 : null;
  line(`insert into public.venue_spaces (id, venue_id, name, capacity_seated, capacity_standing, size_m2, layouts, price_per_day, price_per_hour, min_hours, deposit_pct) values (${q(sid)}, ${q(vid)}, ${q('Ruang utama')}, ${v.seated}, ${v.standing}, ${v.sizeM2 || 'null'}, ${js(v.layouts.map(([name, capacity]) => ({ name, capacity })))}, ${dayPrice}, ${hourly ?? 'null'}, ${hourly ? 4 : 1}, 30) on conflict (id) do nothing;`);
  v.packages.forEach(([name, price], i) => {
    const pax = /per pax/i.test(name);
    const min = pax ? Number((name.match(/min\. (\d+)/) || [])[1] || 1) : null;
    const unit = pax ? 'per_pax' : /hari/i.test(name) && !/half/i.test(name) ? 'per_day' : 'per_event';
    line(`insert into public.venue_packages (id, space_id, name, price, unit, min_pax, sort) values (${q(uid(`pkg:${v.id}:${i}`))}, ${q(sid)}, ${q(name)}, ${price}, ${q(unit)}, ${min ?? 'null'}, ${i}) on conflict (id) do nothing;`);
  });
  line(`insert into public.pov_assets (id, partner_id, venue_space_id, asset_type, scene_key, caption, is_demo) values (${q(uid('pov:venue:' + v.id))}, ${q(pid)}, ${q(sid)}, 'scene_3d', ${q(v.pov)}, 'Simulasi 3D — bukan foto asli venue', true) on conflict (id) do nothing;`);
}

// ---------- Klub & meja ----------
const TCAT = { vip: 'vip', stage: 'stage', sofa: 'sofa', reguler: 'regular', bar: 'bar' };
const clubPartner = {};
for (const c of CLUBS) {
  const pid = partner('club:' + c.id, c.name, 'club_lounge', c.city);
  clubPartner[c.id] = pid;
  const cid = uid('club:' + c.id), fp = uid('plan:club:' + c.id);
  line(`insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values (${q(fp)}, ${q(pid)}, ${q('Denah ' + c.name)}, 100, 70, ${js([{ kind: 'stage', ...c.plan.stage }, ...c.plan.zones.map((z) => ({ kind: 'zone', ...z }))])}, true) on conflict (id) do nothing;`);
  const [open] = c.hours.split('–');
  line(`insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values (${q(cid)}, ${q(pid)}, ${q(c.id)}, ${q(c.name)}, ${q(c.type)}, ${q(city(c.city))}, ${q(c.area)}, ${q(c.desc)}, ${arr(c.music.split(' · '))}, ${q(c.dress)}, ${parseInt(c.age, 10)}, ${js({ days: c.days, hours: c.hours })}, ${q(photo(c.img))}, ${js(c.gallery.map(photo))}, ${q(fp)}, 'published', ${c.featured}, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;`);
  for (const t of c.plan.tables) {
    line(`insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values (${q(uid(`table:${c.id}:${t.id}`))}, ${q(cid)}, ${q(t.id)}, ${q(TCAT[t.cat])}, ${t.cap}, ${t.min}, ${Math.round(t.min * 0.5)}, ${t.x}, ${t.y}, ${t.w ?? 'null'}, ${t.h ?? 'null'}, ${t.r ?? 'null'}) on conflict (id) do nothing;`);
  }
  // Sesi 14 malam ke depan (WIB), relatif terhadap waktu seed dijalankan
  const [hh, mm] = open.split('.').map(Number);
  line(`insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select ${q(cid)}, d::date, 'Malam', (d::date + time '${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}') at time zone 'Asia/Jakarta',
         (d::date + time '${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;`);
  line(`insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values (${q(uid('pov:club:' + c.id))}, ${q(pid)}, ${q(cid)}, 'scene_3d', ${q(c.type === 'rooftop' ? 'rooftop' : 'club')}, 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;`);
}

// ---------- Acara, kategori tiket, kursi ----------
const ECAT = { konser: 'konser', festival: 'festival', olahraga: 'olahraga', pertunjukan: 'pertunjukan', nightlife: 'nightlife' };
for (const e of EVENTS) {
  const pid = e.clubId ? clubPartner[e.clubId] : partner('eo:' + slug(e.organizer), e.organizer, 'event_organizer', e.city);
  const eid = uid('event:' + e.id);
  const map = e.seatmap ? SEATMAPS[e.seatmap] : null;
  let fp = null;
  if (map) {
    fp = uid('plan:event:' + e.id);
    line(`insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values (${q(fp)}, ${q(pid)}, ${q('Peta kursi ' + e.title)}, 100, 80, ${js([{ kind: 'stage', ...map.stage }, ...map.sections.map((s) => ({ kind: 'section', ...s }))])}, true) on conflict (id) do nothing;`);
  }
  const [hh, mm] = e.time.split('.').map(Number);
  // Tanggal acara disimpan sebagai selisih hari dari "hari ini" agar seed tidak basi
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const offset = Math.round((new Date(e.date + 'T00:00:00') - today) / 86400e3);
  const startsLocal = `((now() at time zone 'Asia/Jakarta')::date + ${offset} + time '${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}')`;
  const venueId = e.venueId && VENUES.some((v) => v.id === e.venueId) ? uid('venue:' + e.venueId) : null;
  line(`insert into public.events (id, partner_id, venue_id, slug, title, category, city_id, venue_name, starts_at, ends_at, description, lineup, cover_url, seating_mode, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values (${q(eid)}, ${q(pid)}, ${q(venueId)}, ${q(e.id)}, ${q(e.title)}, ${q(ECAT[e.cat])}, ${q(city(e.city))}, ${q(e.venue)}, ${startsLocal} at time zone 'Asia/Jakarta', ${startsLocal} at time zone 'Asia/Jakarta' + interval '5 hours', ${q(e.desc)}, ${arr([e.artist])}, ${q(photo(e.img))}, ${q(map ? (map.sections.some((s) => s.ga) ? 'mixed' : 'seated') : 'general_admission')}, ${q(fp)}, 'published', ${e.featured}, true, 'Tiket tidak dapat dikembalikan kecuali acara dibatalkan penyelenggara (contoh kebijakan demo).') on conflict (id) do nothing;`);

  const seats = map ? seatsFor(map) : [];
  const seatedCats = new Set(map ? map.sections.filter((s) => !s.ga).map((s) => s.cat) : []);
  Object.entries(e.tickets).forEach(([key, [name, price]], i) => {
    const isSeated = seatedCats.has(key);
    const catSeats = seats.filter((s) => s.cat === key);
    const total = isSeated ? catSeats.length : 500;
    const cid = uid(`cat:${e.id}:${key}`);
    line(`insert into public.ticket_categories (id, event_id, name, price, is_seated, quantity_total, max_per_order, sort) values (${q(cid)}, ${q(eid)}, ${q(name)}, ${price}, ${isSeated}, ${total}, 6, ${i}) on conflict (id) do nothing;`);
    if (isSeated && catSeats.length) {
      const rows = catSeats.map((s) => {
        const num = Number(s.id.split('-')[1].replace(/^[A-Z]+/, ''));
        return `(${q(uid(`seat:${e.id}:${s.id}`))}, ${q(eid)}, ${q(cid)}, ${q(s.sec)}, ${q(s.row)}, ${num}, ${s.x.toFixed(2)}, ${s.y.toFixed(2)})`;
      });
      line(`insert into public.seats (id, event_id, category_id, section, row_label, seat_number, x, y) values\n  ${rows.join(',\n  ')}\non conflict (id) do nothing;`);
    }
  });
  line(`insert into public.pov_assets (id, partner_id, event_id, asset_type, scene_key, caption, is_demo) values (${q(uid('pov:event:' + e.id))}, ${q(pid)}, ${q(eid)}, 'scene_3d', ${q(e.pov)}, 'Simulasi 3D — bukan pandangan asli dari kursi', true) on conflict (id) do nothing;`);
}
line('commit;');

const file = resolve(here, 'seed-dev.sql');
writeFileSync(file, out.join('\n') + '\n');
console.log(`seed-dev.sql: ${partners.size} mitra, ${VENUES.length} venue, ${CLUBS.length} klub, ${EVENTS.length} acara`);
