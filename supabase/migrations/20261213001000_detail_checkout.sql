-- M3: data halaman detail (berbasis slug, karena URL situs memakai slug), checkout tiket berdasar label kursi,
-- detail pesanan milik sendiri, dan pass/QR milik sendiri.

-- ---------- Klub: meja + status untuk satu tanggal ----------
create or replace function public.club_live(p_slug text, p_date date)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select * from public.clubs where slug = p_slug and status = 'published'),
  s as (select x.* from public.club_sessions x join c on c.id = x.club_id
        where x.session_date = p_date order by x.starts_at limit 1)
  select jsonb_build_object(
    'club_id', c.id, 'hold_minutes', c.hold_minutes,
    'session', (select jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
                 'open', s.status = 'open' and s.ends_at > now(), 'multiplier', s.min_spend_multiplier) from s),
    'tables', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'code', t.code, 'capacity', t.capacity,
        'min_spend', round(t.min_spend * coalesce((select min_spend_multiplier from s), 1)),
        'deposit', round(t.deposit_amount * coalesce((select min_spend_multiplier from s), 1)),
        'status', coalesce((select a.status from s, public.get_table_availability(s.id) a where a.table_id = t.id), 'unavailable'))
      order by t.code) from public.club_tables t where t.club_id = c.id and t.is_active), '[]'::jsonb))
  from c
$$;

-- ---------- Acara: kategori + kursi yang tidak tersedia (label "SEKSI-BARISNOMOR") ----------
create or replace function public.event_live(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with e as (select * from public.events where slug = p_slug and status = 'published')
  select jsonb_build_object(
    'event_id', e.id, 'hold_minutes', e.hold_minutes,
    'on_sale', e.starts_at > now() and (e.sales_start is null or e.sales_start <= now()) and (e.sales_end is null or e.sales_end > now()),
    'categories', coalesce((select jsonb_agg(to_jsonb(i)) from public.get_ticket_inventory(e.id) i), '[]'::jsonb),
    'taken', coalesce((select jsonb_agg(s.section || '-' || s.row_label || s.seat_number)
              from public.get_seat_availability(e.id) a join public.seats s on s.id = a.seat_id
              where a.status <> 'available'), '[]'::jsonb))
  from e
$$;

-- Tahan tiket berdasarkan nama kategori & label kursi (frontend tidak perlu tahu id kursi).
-- p_items: [{"name": "Festival", "quantity": 2}] untuk kategori tanpa kursi.
create or replace function public.hold_tickets_by_label(
  p_slug text, p_items jsonb, p_seat_labels text[], p_idempotency_key text,
  p_contact_name text default null, p_contact_phone text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.events; v_items jsonb; v_seats uuid[]; v_n int;
begin
  perform public._require_user();
  select * into e from public.events where slug = p_slug and status = 'published';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_items is not null and jsonb_typeof(p_items) <> 'array' then raise exception 'ITEMS_INVALID' using errcode = 'P0001'; end if;
  if coalesce(array_length(p_seat_labels, 1), 0) > 10 then raise exception 'MAX_PER_ORDER' using errcode = 'P0001'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('category_id', c.id, 'quantity', (x ->> 'quantity')::int)), '[]'::jsonb)
    into v_items
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
  join public.ticket_categories c on c.event_id = e.id and c.name = x ->> 'name' and c.is_active
  where coalesce((x ->> 'quantity')::int, 0) > 0;
  if jsonb_array_length(v_items) <> (select count(*) from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
                                     where coalesce((x ->> 'quantity')::int, 0) > 0) then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0001';
  end if;

  select array_agg(s.id), count(*) into v_seats, v_n
  from public.seats s where s.event_id = e.id and (s.section || '-' || s.row_label || s.seat_number) = any (coalesce(p_seat_labels, '{}'));
  if coalesce(v_n, 0) <> coalesce(array_length(p_seat_labels, 1), 0) then raise exception 'SEAT_NOT_FOUND' using errcode = 'P0001'; end if;

  return public.hold_tickets(e.id, v_items, coalesce(v_seats, '{}'), p_idempotency_key, p_contact_name, p_contact_phone);
end $$;

-- ---------- Venue: ruang, paket, jadwal sibuk 180 hari ----------
create or replace function public.venue_live(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with v as (select * from public.venues where slug = p_slug and status = 'published'),
  sp as (select x.* from public.venue_spaces x join v on v.id = x.venue_id where x.is_active order by x.name limit 1)
  select jsonb_build_object(
    'venue_id', v.id,
    'space', (select jsonb_build_object('id', sp.id, 'name', sp.name, 'min_hours', sp.min_hours, 'deposit_pct', sp.deposit_pct,
               'price_per_hour', sp.price_per_hour, 'price_per_day', sp.price_per_day, 'requires_approval', sp.requires_approval,
               'capacity', greatest(coalesce(sp.capacity_seated, 0), coalesce(sp.capacity_standing, 0))) from sp),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price, 'unit', p.unit, 'min_pax', p.min_pax) order by p.sort)
                 from public.venue_packages p join sp on sp.id = p.space_id where p.is_active), '[]'::jsonb),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('starts_at', b.starts_at, 'ends_at', b.ends_at, 'kind', b.kind))
              from sp, public.get_space_busy(sp.id, now(), now() + interval '180 days') b), '[]'::jsonb))
  from v
$$;

-- ---------- Pesanan milik sendiri: detail + item + pass (dengan token QR) ----------
create or replace function public.my_booking_detail(p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id and customer_id = v_user;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'pillar', b.pillar, 'status', b.status, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
    'guest_count', b.guest_count, 'subtotal', b.subtotal, 'min_spend', b.min_spend, 'amount_due_now', b.amount_due_now,
    'amount_paid', b.amount_paid, 'amount_refunded', b.amount_refunded, 'hold_expires_at', b.hold_expires_at,
    'contact_name', b.contact_name, 'contact_phone', b.contact_phone, 'created_at', b.created_at, 'now', now(),
    'title', coalesce((select name from public.venues where id = b.venue_id), (select name from public.clubs where id = b.club_id),
                      (select title from public.events where id = b.event_id)),
    'slug', coalesce((select slug from public.venues where id = b.venue_id), (select slug from public.clubs where id = b.club_id),
                     (select slug from public.events where id = b.event_id)),
    'items', coalesce((select jsonb_agg(jsonb_build_object('description', i.description, 'quantity', i.quantity, 'unit_price', i.unit_price, 'amount', i.amount) order by i.description)
              from public.booking_items i where i.booking_id = b.id), '[]'::jsonb),
    'passes', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'status', t.status, 'kind', t.kind,
                 'token', case when t.status = 'valid' and b.status in ('confirmed', 'completed') then s.token end) order by t.label)
              from public.tickets t left join public.ticket_secrets s on s.ticket_id = t.id where t.booking_id = b.id), '[]'::jsonb));
end $$;

-- Pass berlaku milik sendiri (untuk tab Tiket): token hanya untuk pesanan terkonfirmasi
create or replace function public.my_passes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'kind', t.kind, 'status', t.status, 'holder_name', t.holder_name,
      'issued_at', t.issued_at, 'used_at', t.used_at, 'booking_id', b.id, 'reference', b.reference, 'starts_at', b.starts_at,
      'title', coalesce(v.name, c.name, e.title),
      'token', case when t.status = 'valid' and b.status in ('confirmed', 'completed') then s.token end)
    order by b.starts_at desc nulls last, t.label), '[]'::jsonb)
  from public.tickets t join public.bookings b on b.id = t.booking_id
  left join public.ticket_secrets s on s.ticket_id = t.id
  left join public.venues v on v.id = b.venue_id
  left join public.clubs c on c.id = b.club_id
  left join public.events e on e.id = b.event_id
  where b.customer_id = auth.uid()
$$;

revoke execute on function public.club_live(text, date), public.event_live(text), public.venue_live(text),
  public.hold_tickets_by_label(text, jsonb, text[], text, text, text), public.my_booking_detail(uuid), public.my_passes() from public;
grant execute on function public.club_live(text, date), public.event_live(text), public.venue_live(text) to anon, authenticated;
grant execute on function public.hold_tickets_by_label(text, jsonb, text[], text, text, text), public.my_booking_detail(uuid), public.my_passes() to authenticated;
grant execute on function public.club_live(text, date), public.event_live(text), public.venue_live(text),
  public.hold_tickets_by_label(text, jsonb, text[], text, text, text), public.my_booking_detail(uuid), public.my_passes() to service_role;
