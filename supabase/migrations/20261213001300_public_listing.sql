-- M5b: detail listing publik langsung dari database (untuk listing mitra yang bukan data demo).
-- Satu panggilan mengembalikan semua info tampilan. Hanya listing tayang, kecuali mitra pemilik / staf (pratinjau draf).
-- Inventaris & harga final tetap dari club_live / event_live / venue_live / quote_venue.

create or replace function public.public_listing(p_kind text, p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.venues; c public.clubs; e public.events; r jsonb;
begin
  if p_kind = 'venue' then
    select * into v from public.venues where slug = p_slug;
    if not found or not public.can_view_listing(v.partner_id, v.status) then return null; end if;
    select jsonb_build_object(
      'slug', v.slug, 'name', v.name, 'category', v.category, 'city_name', ci.name, 'area', v.area, 'address', v.address,
      'description', v.description, 'amenities', v.amenities, 'event_kinds', v.event_kinds, 'cover_url', v.cover_url, 'photos', v.photos,
      'capacity_max', v.capacity_max, 'price_from', v.price_from, 'response_time', v.response_time, 'cancellation_policy', v.cancellation_policy,
      'status', v.status, 'is_demo', v.is_demo, 'partner_name', p.display_name, 'rating_avg', v.rating_avg, 'rating_count', v.rating_count,
      'spaces', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'capacity_seated', s.capacity_seated, 'capacity_standing', s.capacity_standing,
          'size_m2', s.size_m2, 'layouts', s.layouts, 'price_per_hour', s.price_per_hour, 'price_per_day', s.price_per_day, 'min_hours', s.min_hours,
          'packages', coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'price', k.price, 'unit', k.unit) order by k.sort, k.price)
                                from public.venue_packages k where k.space_id = s.id and k.is_active), '[]'::jsonb)) order by s.created_at)
        from public.venue_spaces s where s.venue_id = v.id and s.is_active), '[]'::jsonb))
    into r from public.cities ci, public.partners p where ci.id = v.city_id and p.id = v.partner_id;
    return r;
  elsif p_kind = 'club' then
    select * into c from public.clubs where slug = p_slug;
    if not found or not public.can_view_listing(c.partner_id, c.status) then return null; end if;
    select jsonb_build_object(
      'slug', c.slug, 'name', c.name, 'type', c.type, 'city_name', ci.name, 'area', c.area, 'address', c.address, 'description', c.description,
      'music', c.music, 'dress_code', c.dress_code, 'min_age', c.min_age, 'schedule', c.schedule, 'cover_url', c.cover_url, 'photos', c.photos,
      'status', c.status, 'is_demo', c.is_demo, 'partner_name', p.display_name,
      'tables', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'category', t.category, 'capacity', t.capacity, 'min_spend', t.min_spend,
          'deposit', t.deposit_amount, 'x', t.x, 'y', t.y, 'w', t.w, 'h', t.h) order by t.code)
        from public.club_tables t where t.club_id = c.id and t.is_active), '[]'::jsonb),
      'next_sessions', coalesce((select jsonb_agg(jsonb_build_object('date', s.session_date, 'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.session_date)
        from (select * from public.club_sessions where club_id = c.id and status = 'open' and ends_at > now() order by session_date limit 14) s), '[]'::jsonb))
    into r from public.cities ci, public.partners p where ci.id = c.city_id and p.id = c.partner_id;
    return r;
  elsif p_kind = 'event' then
    select * into e from public.events where slug = p_slug;
    if not found or not public.can_view_listing(e.partner_id, e.status) then return null; end if;
    select jsonb_build_object(
      'slug', e.slug, 'title', e.title, 'category', e.category, 'city_name', ci.name, 'venue_name', e.venue_name, 'address', e.address,
      'starts_at', e.starts_at, 'ends_at', e.ends_at, 'doors_open_at', e.doors_open_at, 'description', e.description, 'lineup', e.lineup,
      'cover_url', e.cover_url, 'photos', e.photos, 'seating_mode', e.seating_mode, 'min_age', e.min_age, 'cancellation_policy', e.cancellation_policy,
      'status', e.status, 'is_demo', e.is_demo, 'partner_name', p.display_name,
      'categories', coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'price', k.price, 'is_seated', k.is_seated, 'color', k.color,
          'sections', coalesce((select jsonb_agg(jsonb_build_object('section', z.section, 'rows', z.nrows, 'cols', z.ncols) order by z.section)
             from (select s.section, count(distinct s.row_label)::int nrows, max(s.seat_number)::int ncols
                   from public.seats s where s.category_id = k.id group by s.section) z), '[]'::jsonb)) order by k.sort, k.price desc)
        from public.ticket_categories k where k.event_id = e.id and k.is_active), '[]'::jsonb))
    into r from public.cities ci, public.partners p where ci.id = e.city_id and p.id = e.partner_id;
    return r;
  end if;
  return null;
end $$;

revoke execute on function public.public_listing(text, text) from public;
grant execute on function public.public_listing(text, text) to anon, authenticated, service_role;
