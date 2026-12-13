-- VENOVIA — Migrasi 9: pencarian & penemuan (dipakai halaman daftar venue / meja / acara)
-- Hanya listing "published". Tidak mengembalikan data pribadi. Hasil: {"total": n, "items": [...]}.
-- Zona waktu tampilan: Asia/Jakarta (WIB).

create or replace function public._q_like(p_q text)
returns text language sql immutable set search_path = '' as $$
  -- buang karakter wildcard dari input pengguna, lalu bungkus untuk ILIKE
  select case when coalesce(btrim(p_q), '') = '' then null
              else '%' || regexp_replace(left(btrim(p_q), 80), '[%_\\]', '', 'g') || '%' end
$$;

-- ---------- Venue ----------
create or replace function public.search_venues(
  p_q text default null, p_city text default null, p_category public.venue_category default null,
  p_kind text default null, p_guests int default null, p_price_min bigint default null, p_price_max bigint default null,
  p_date date default null, p_sort text default 'recommended', p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select v.*, c.name city_name,
      (select max(s.capacity_seated) from public.venue_spaces s where s.venue_id = v.id and s.is_active) cap_seated,
      (select max(greatest(coalesce(s.capacity_standing, 0), coalesce(s.capacity_seated, 0))) from public.venue_spaces s where s.venue_id = v.id and s.is_active) cap_max,
      exists (select 1 from public.pov_assets a join public.venue_spaces s on s.id = a.venue_space_id where s.venue_id = v.id) has_pov
    from public.venues v join public.cities c on c.id = v.city_id
    where v.status = 'published'
      and (public._q_like(p_q) is null or v.name ilike public._q_like(p_q) or v.area ilike public._q_like(p_q) or c.name ilike public._q_like(p_q))
      and (p_city is null or v.city_id = p_city)
      and (p_category is null or v.category = p_category or (p_category = 'stadium' and v.category = 'arena'))
      and (p_kind is null or p_kind = any (v.event_kinds))
      and (p_price_min is null or v.price_from >= p_price_min)
      and (p_price_max is null or v.price_from <= p_price_max)
  ), filtered as (
    select * from base b
    where (p_guests is null or b.cap_max >= p_guests)
      and (p_date is null or exists (
        select 1 from public.venue_spaces s where s.venue_id = b.id and s.is_active
          and (p_guests is null or greatest(coalesce(s.capacity_standing, 0), coalesce(s.capacity_seated, 0)) >= p_guests)
          and public._space_is_free(s, tstzrange((p_date::timestamp at time zone 'Asia/Jakarta'), ((p_date + 1)::timestamp at time zone 'Asia/Jakarta')))))
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.ord) from (
      select row_number() over (order by
               case when p_sort = 'price' then f.price_from end asc nulls last,
               case when p_sort = 'price_desc' then f.price_from end desc nulls last,
               case when p_sort = 'cap' then f.cap_max end desc nulls last,
               case when p_sort = 'rating' then f.rating_avg end desc,
               f.is_featured desc, f.rating_avg desc, f.name) ord,
             f.slug, f.name, f.category, f.city_id, f.city_name, f.area, f.cover_url, f.photos, f.cap_seated, f.cap_max,
             f.price_from, f.response_time, f.has_pov, f.is_featured, f.is_demo, f.rating_avg, f.rating_count, f.event_kinds
      from filtered f
      order by 1
      limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb))
$$;

-- ---------- Klub & meja (ketersediaan nyata per tanggal) ----------
create or replace function public.search_clubs(
  p_q text default null, p_city text default null, p_type public.club_type default null,
  p_date date default null, p_guests int default null, p_budget bigint default null,
  p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select c.*, ci.name city_name,
      (select min(t.min_spend) from public.club_tables t where t.club_id = c.id and t.is_active) min_from,
      s.id session_id, s.starts_at session_starts, s.min_spend_multiplier mult
    from public.clubs c join public.cities ci on ci.id = c.city_id
    left join public.club_sessions s on s.club_id = c.id and s.status = 'open'
      and s.session_date = coalesce(p_date, (now() at time zone 'Asia/Jakarta')::date) and s.ends_at > now()
    where c.status = 'published'
      and (public._q_like(p_q) is null or c.name ilike public._q_like(p_q) or c.area ilike public._q_like(p_q)
           or array_to_string(c.music, ' ') ilike public._q_like(p_q))
      and (p_city is null or c.city_id = p_city)
      and (p_type is null or c.type = p_type)
  ), fit as (
    select b.*,
      (select count(*) from public.club_tables t
       where b.session_id is not null and t.club_id = b.id and t.is_active
         and (p_guests is null or t.capacity >= p_guests)
         and (p_budget is null or round(t.min_spend * b.mult) <= p_budget)
         and not exists (select 1 from public.club_table_blocks k where k.table_id = t.id and k.session_id = b.session_id)
         and not exists (select 1 from public.inventory_holds h where h.kind = 'table' and h.table_id = t.id and h.session_id = b.session_id
                         and h.state in ('active', 'converted') and (h.state = 'converted' or h.expires_at > now())))::int fit_count
    from base b
  ), filtered as (select * from fit where fit_count > 0)
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.ord) from (
      select row_number() over (order by f.is_featured desc, f.rating_avg desc, f.name) ord,
             f.slug, f.name, f.type, f.city_id, f.city_name, f.area, f.cover_url, f.music, f.schedule, f.dress_code, f.min_age,
             f.min_from, f.fit_count, f.session_id, f.session_starts, f.is_featured, f.is_demo, f.rating_avg
      from filtered f order by 1
      limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb))
$$;

-- ---------- Acara ----------
create or replace function public.search_events(
  p_q text default null, p_city text default null, p_category public.event_category default null,
  p_from date default null, p_to date default null, p_price_max bigint default null,
  p_sort text default 'date', p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select e.*, ci.name city_name,
      (select min(tc.price) from public.ticket_categories tc where tc.event_id = e.id and tc.is_active) min_price,
      (select sum(tc.quantity_total - tc.quantity_allocated) from public.ticket_categories tc where tc.event_id = e.id and tc.is_active) remaining,
      (e.starts_at at time zone 'Asia/Jakarta') local_start
    from public.events e join public.cities ci on ci.id = e.city_id
    where e.status = 'published' and e.starts_at > now()
      and (public._q_like(p_q) is null or e.title ilike public._q_like(p_q) or e.venue_name ilike public._q_like(p_q)
           or array_to_string(e.lineup, ' ') ilike public._q_like(p_q) or ci.name ilike public._q_like(p_q))
      and (p_city is null or e.city_id = p_city)
      and (p_category is null or e.category = p_category)
      and (p_from is null or (e.starts_at at time zone 'Asia/Jakarta')::date >= p_from)
      and (p_to is null or (e.starts_at at time zone 'Asia/Jakarta')::date <= p_to)
  ), filtered as (select * from base where p_price_max is null or min_price <= p_price_max)
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.ord) from (
      select row_number() over (order by
               case when p_sort = 'price' then f.min_price end asc nulls last,
               case when p_sort = 'featured' then f.is_featured end desc,
               f.starts_at, f.title) ord,
             f.slug, f.title, f.category, f.city_id, f.city_name, f.venue_name, f.cover_url, f.starts_at,
             to_char(f.local_start, 'YYYY-MM-DD') local_date, to_char(f.local_start, 'HH24.MI') local_time,
             f.min_price, f.remaining, f.seating_mode, f.lineup, f.is_featured, f.is_demo
      from filtered f order by 1
      limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb))
$$;

-- ---------- Akun pelanggan: ringkasan aktivitas sendiri ----------
create or replace function public.my_bookings(p_limit int default 50, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select b.id, b.reference, b.pillar, b.status, b.starts_at, b.ends_at, b.guest_count, b.subtotal, b.min_spend,
      b.amount_due_now, b.amount_paid, b.amount_refunded, b.hold_expires_at, b.created_at, b.cancel_reason,
      coalesce(v.name, c.name, e.title) title, coalesce(v.slug, c.slug, e.slug) slug, coalesce(v.cover_url, c.cover_url, e.cover_url) cover_url,
      (select count(*) from public.tickets t where t.booking_id = b.id and t.status = 'valid')::int valid_passes
    from public.bookings b
    left join public.venues v on v.id = b.venue_id
    left join public.clubs c on c.id = b.club_id
    left join public.events e on e.id = b.event_id
    where b.customer_id = auth.uid()
    order by b.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) x
$$;

-- Favorit dengan detail listing (hanya milik sendiri)
create or replace function public.my_favorites()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('target_type', f.target_type, 'slug', coalesce(v.slug, c.slug, e.slug),
    'name', coalesce(v.name, c.name, e.title), 'cover_url', coalesce(v.cover_url, c.cover_url, e.cover_url), 'created_at', f.created_at)
    order by f.created_at desc), '[]'::jsonb)
  from public.favorites f
  left join public.venues v on f.target_type = 'venue' and v.id = f.target_id and v.status = 'published'
  left join public.clubs c on f.target_type = 'club' and c.id = f.target_id and c.status = 'published'
  left join public.events e on f.target_type = 'event' and e.id = f.target_id and e.status = 'published'
  where f.user_id = auth.uid() and coalesce(v.id, c.id, e.id) is not null
$$;

-- Simpan/hapus favorit berdasarkan slug (frontend memakai slug di URL)
create or replace function public.toggle_favorite(p_type text, p_slug text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_id uuid;
begin
  v_id := case p_type
    when 'venue' then (select id from public.venues where slug = p_slug and status = 'published')
    when 'club' then (select id from public.clubs where slug = p_slug and status = 'published')
    when 'event' then (select id from public.events where slug = p_slug and status = 'published') end;
  if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  delete from public.favorites where user_id = v_user and target_type = p_type and target_id = v_id;
  if found then return false; end if;
  if (select count(*) from public.favorites where user_id = v_user) >= 500 then raise exception 'FAVORITES_LIMIT' using errcode = 'P0001'; end if;
  insert into public.favorites (user_id, target_type, target_id) values (v_user, p_type, v_id);
  return true;
end $$;

revoke execute on function public._q_like(text) from public, anon, authenticated;
revoke execute on function public.search_venues(text, text, public.venue_category, text, int, bigint, bigint, date, text, int, int),
  public.search_clubs(text, text, public.club_type, date, int, bigint, int, int),
  public.search_events(text, text, public.event_category, date, date, bigint, text, int, int),
  public.my_bookings(int, int), public.my_favorites(), public.toggle_favorite(text, text) from public;
grant execute on function public.search_venues(text, text, public.venue_category, text, int, bigint, bigint, date, text, int, int),
  public.search_clubs(text, text, public.club_type, date, int, bigint, int, int),
  public.search_events(text, text, public.event_category, date, date, bigint, text, int, int) to anon, authenticated;
grant execute on function public.my_bookings(int, int), public.my_favorites(), public.toggle_favorite(text, text) to authenticated;
grant execute on function public._q_like(text), public.search_venues(text, text, public.venue_category, text, int, bigint, bigint, date, text, int, int),
  public.search_clubs(text, text, public.club_type, date, int, bigint, int, int),
  public.search_events(text, text, public.event_category, date, date, bigint, text, int, int),
  public.my_bookings(int, int), public.my_favorites(), public.toggle_favorite(text, text) to service_role;
