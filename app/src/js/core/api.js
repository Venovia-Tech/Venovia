// Lapisan data pencarian. Mode live: fungsi pencarian di database (Supabase).
// Hasil dipetakan ke bentuk yang sama dengan data demo supaya komponen kartu tidak berubah.
import { rpc } from './backend.js';

// Jenis venue di UI (data demo) <-> kategori di database
export const VENUE_TYPE_TO_CAT = { ballroom: 'ballroom', convention: 'convention_hall', wedding: 'wedding', corporate: 'meeting_room', stadium: 'stadium', private: 'private_space', outdoor: 'outdoor' };
const CAT_TO_VENUE_TYPE = { ballroom: 'ballroom', hotel: 'ballroom', convention_hall: 'convention', wedding: 'wedding', meeting_room: 'corporate', stadium: 'stadium', arena: 'stadium', private_space: 'private', outdoor: 'outdoor' };
export const cityId = (name) => (name ? name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : null);
const imgName = (path) => (path || '').replace(/^.*\//, '').replace(/\.webp$/, '') || 'banquet-hall';
const nz = (v) => (v === '' || v === undefined ? null : v);
const n = (v) => (v === '' || v == null || Number.isNaN(+v) ? null : +v);

export async function searchVenues(f, { limit = 12, offset = 0 } = {}) {
  const r = await rpc('search_venues', {
    p_q: nz(f.q), p_city: cityId(f.city), p_category: VENUE_TYPE_TO_CAT[f.type] || null, p_kind: nz(f.kind),
    p_guests: n(f.guests), p_price_min: n(f.priceMin), p_price_max: n(f.priceMax), p_date: nz(f.date),
    p_sort: f.sort || 'recommended', p_limit: limit, p_offset: offset,
  });
  return {
    total: r.total,
    items: r.items.map((v) => ({
      id: v.slug, name: v.name, type: CAT_TO_VENUE_TYPE[v.category] || 'private', city: v.city_name, area: v.area || v.city_name,
      img: imgName(v.cover_url), seated: v.cap_seated || v.cap_max, standing: v.cap_max, priceFrom: Number(v.price_from || 0),
      priceUnit: 'mulai', response: v.response_time || '–', pov: v.has_pov, kinds: v.event_kinds || [], isDemo: v.is_demo,
    })),
  };
}

export async function searchClubs(f, { limit = 12, offset = 0 } = {}) {
  const r = await rpc('search_clubs', {
    p_q: nz(f.q), p_city: cityId(f.city), p_type: nz(f.type), p_date: nz(f.date),
    p_guests: n(f.guests), p_budget: n(f.budget), p_limit: limit, p_offset: offset,
  });
  return {
    total: r.total,
    items: r.items.map((c) => ({
      id: c.slug, name: c.name, type: c.type, city: c.city_name, area: c.area || c.city_name, img: imgName(c.cover_url),
      music: (c.music || []).join(' · '), days: c.schedule?.days || '', hours: c.schedule?.hours || '', minFrom: Number(c.min_from || 0),
      fit: c.fit_count, sessionId: c.session_id, isDemo: c.is_demo,
    })),
  };
}

export async function searchEvents(f, { limit = 12, offset = 0 } = {}) {
  const r = await rpc('search_events', {
    p_q: nz(f.q), p_city: cityId(f.city), p_category: nz(f.cat), p_from: nz(f.from), p_to: nz(f.to),
    p_price_max: n(f.priceMax), p_sort: f.sort || 'date', p_limit: limit, p_offset: offset,
  });
  return {
    total: r.total,
    items: r.items.map((e) => ({
      id: e.slug, title: e.title, cat: e.category, city: e.city_name, venue: e.venue_name, date: e.local_date, time: e.local_time,
      img: imgName(e.cover_url), seatmap: e.seating_mode !== 'general_admission', featured: e.is_featured,
      tickets: { from: ['Mulai', Number(e.min_price || 0)] }, remaining: e.remaining, isDemo: e.is_demo,
    })),
  };
}
