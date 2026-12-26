-- VENOVIA AI OPERATIONS — Migrasi 18: fungsi yang boleh dipanggil AI (tool calling).
-- Semua angka berasal dari database dan sudah diformat (…_text) supaya AI tidak menghitung atau menebak harga.

-- ---------- search_venues ----------
create or replace function public.ai_search_venues(p_kind text default null, p_query text default null, p_city text default null,
  p_date date default null, p_guests int default null, p_budget bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_city text; v_date date := p_date; r jsonb; out jsonb := '{}'::jsonb; v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if p_kind is not null and p_kind not in ('club', 'venue', 'event') then raise exception 'KIND_INVALID' using errcode = 'P0001'; end if;
  if v_date < v_today then raise exception 'DATE_IN_PAST' using errcode = 'P0001'; end if;
  if nullif(btrim(p_city), '') is not null then
    select id into v_city from public.cities where id = lower(btrim(p_city)) or name ilike public._q_like(p_city) order by sort limit 1;
    if v_city is null then
      return jsonb_build_object('error', 'CITY_NOT_AVAILABLE', 'available_cities', (select jsonb_agg(name order by sort, name) from public.cities));
    end if;
  end if;
  if coalesce(p_kind, 'club') = 'club' then
    -- semua klub tayang; jumlah meja hanya dihitung bila tanggal diberikan
    select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(x.j order by x.ord) filter (where x.ord <= 8), '[]'::jsonb)) into r from (
      select row_number() over (order by c.is_featured desc, c.rating_avg desc, c.name) ord, jsonb_strip_nulls(jsonb_build_object(
        'slug', c.slug, 'name', c.name, 'type', c.type, 'city', ci.name, 'area', c.area, 'music', to_jsonb(c.music), 'min_age', c.min_age,
        'min_spend_from_text', (select public._rp(min(t.min_spend)) from public.club_tables t where t.club_id = c.id and t.is_active),
        'open_on_date', case when v_date is not null then s.id is not null end,
        'available_tables', case when s.id is not null then a.n end, 'is_demo', c.is_demo)) j
      from public.clubs c join public.cities ci on ci.id = c.city_id
      left join lateral (select x.* from public.club_sessions x where x.club_id = c.id and x.session_date = v_date and x.status = 'open' and x.ends_at > now() order by x.starts_at limit 1) s on true
      left join lateral (select count(*) n from public.get_table_availability(s.id) g join public.club_tables t on t.id = g.table_id
        where g.status = 'available' and (p_guests is null or t.capacity >= p_guests) and (p_budget is null or round(t.min_spend * s.min_spend_multiplier) <= p_budget)) a on s.id is not null
      where c.status = 'published' and (v_city is null or c.city_id = v_city)
        and (public._q_like(p_query) is null or c.name ilike public._q_like(p_query) or c.area ilike public._q_like(p_query) or array_to_string(c.music, ' ') ilike public._q_like(p_query))
        and (v_date is null or (s.id is not null and a.n > 0))
        and (v_date is not null or (p_guests is null and p_budget is null) or exists (select 1 from public.club_tables t where t.club_id = c.id and t.is_active
             and (p_guests is null or t.capacity >= p_guests) and (p_budget is null or t.min_spend <= p_budget)))
    ) x;
    out := out || jsonb_build_object('clubs', r);
  end if;
  if coalesce(p_kind, 'venue') = 'venue' then
    r := public.search_venues(p_q => p_query, p_city => v_city, p_guests => p_guests, p_price_max => p_budget, p_date => v_date, p_limit => 8);
    out := out || jsonb_build_object('venues', jsonb_build_object('total', r -> 'total', 'items', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'slug', i ->> 'slug', 'name', i ->> 'name', 'category', i ->> 'category', 'city', i ->> 'city_name', 'area', i ->> 'area', 'capacity_max', i -> 'cap_max',
      'price_from_text', public._rp((i ->> 'price_from')::bigint), 'is_demo', i -> 'is_demo'))), '[]'::jsonb) from jsonb_array_elements(r -> 'items') i)));
  end if;
  if coalesce(p_kind, 'event') = 'event' then
    r := public.search_events(p_q => p_query, p_city => v_city, p_from => v_date, p_to => v_date, p_price_max => p_budget, p_limit => 8);
    out := out || jsonb_build_object('events', jsonb_build_object('total', r -> 'total', 'items', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'slug', e.slug, 'title', e.title, 'category', e.category, 'city', ci.name, 'venue_name', e.venue_name, 'starts_at_text', public._wib(e.starts_at),
      'price_from_text', (select public._rp(min(t.price)) from public.ticket_categories t where t.event_id = e.id and t.is_active), 'is_demo', e.is_demo)) order by e.starts_at), '[]'::jsonb)
      from jsonb_array_elements(r -> 'items') i join public.events e on e.slug = i ->> 'slug' join public.cities ci on ci.id = e.city_id)));
  end if;
  return out;
end $$;

-- ---------- get_venue_details ----------
create or replace function public.ai_get_venue_details(p_kind text, p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.clubs; v public.venues; e public.events; v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if p_kind = 'club' then
    select * into c from public.clubs where slug = p_slug and status = 'published';
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    return jsonb_strip_nulls(jsonb_build_object('kind', 'club', 'slug', c.slug, 'name', c.name, 'type', c.type, 'city', (select name from public.cities where id = c.city_id),
      'area', c.area, 'address', c.address, 'description', c.description, 'music', to_jsonb(c.music), 'dress_code', c.dress_code, 'min_age', c.min_age,
      'schedule', c.schedule, 'cancellation_policy', c.cancellation_policy, 'hold_minutes', c.hold_minutes, 'is_demo', c.is_demo,
      'table_types', (select jsonb_agg(jsonb_build_object('category', q.category, 'tables', q.n, 'capacity_max', q.cap, 'min_spend_from_text', public._rp(q.ms), 'deposit_from_text', public._rp(q.dep)) order by q.ms desc)
        from (select t.category, count(*) n, max(t.capacity) cap, min(t.min_spend) ms, min(t.deposit_amount) dep from public.club_tables t where t.club_id = c.id and t.is_active group by 1) q),
      'next_open_dates', (select jsonb_agg(d.session_date order by d.session_date) from (select s.session_date from public.club_sessions s
        where s.club_id = c.id and s.status = 'open' and s.ends_at > now() and s.session_date >= v_today - 1 order by s.session_date limit 8) d)));
  elsif p_kind = 'venue' then
    select * into v from public.venues where slug = p_slug and status = 'published';
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    return jsonb_strip_nulls(jsonb_build_object('kind', 'venue', 'slug', v.slug, 'name', v.name, 'category', v.category, 'city', (select name from public.cities where id = v.city_id),
      'area', v.area, 'address', v.address, 'description', v.description, 'amenities', to_jsonb(v.amenities), 'suitable_for', to_jsonb(v.event_kinds),
      'cancellation_policy', v.cancellation_policy, 'response_time', v.response_time, 'is_demo', v.is_demo,
      'spaces', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', s.name, 'capacity_seated', s.capacity_seated, 'capacity_standing', s.capacity_standing,
          'price_per_hour_text', case when s.price_per_hour is not null then public._rp(s.price_per_hour) end, 'price_per_day_text', case when s.price_per_day is not null then public._rp(s.price_per_day) end,
          'min_hours', s.min_hours, 'deposit_pct', s.deposit_pct,
          'packages', (select jsonb_agg(jsonb_build_object('name', p.name, 'price_text', public._rp(p.price), 'unit', p.unit, 'min_pax', p.min_pax) order by p.sort) from public.venue_packages p where p.space_id = s.id and p.is_active))) order by s.name)
        from public.venue_spaces s where s.venue_id = v.id and s.is_active),
      'booking', 'Sewa venue diajukan lewat website dan perlu persetujuan pengelola.', 'page', 'venue/detail.html?id=' || v.slug));
  elsif p_kind = 'event' then
    select * into e from public.events where slug = p_slug and status = 'published';
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    return jsonb_strip_nulls(jsonb_build_object('kind', 'event', 'slug', e.slug, 'title', e.title, 'category', e.category, 'city', (select name from public.cities where id = e.city_id),
      'venue_name', e.venue_name, 'address', e.address, 'starts_at_text', public._wib(e.starts_at), 'ends_at_text', public._wib(e.ends_at), 'lineup', to_jsonb(e.lineup),
      'description', e.description, 'min_age', e.min_age, 'cancellation_policy', e.cancellation_policy, 'is_demo', e.is_demo,
      'tickets', (select jsonb_agg(jsonb_build_object('name', i.name, 'price_text', public._rp(i.price), 'remaining', i.remaining, 'max_per_order', i.max_per_order)) from public.get_ticket_inventory(e.id) i),
      'booking', 'Tiket dibeli lewat website.', 'page', 'acara/detail.html?id=' || e.slug));
  end if;
  raise exception 'KIND_INVALID' using errcode = 'P0001';
end $$;

-- Sesi klub untuk satu tanggal (dipakai tiga fungsi berikut)
create or replace function public._club_session(p_slug text, p_date date, out o_club public.clubs, out o_session public.club_sessions)
language plpgsql stable set search_path = '' as $$
begin
  select * into o_club from public.clubs where slug = p_slug and status = 'published';
  if o_club.id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_date is null then raise exception 'DATE_REQUIRED' using errcode = 'P0001'; end if;
  select * into o_session from public.club_sessions where club_id = o_club.id and session_date = p_date and status = 'open' and ends_at > now() order by starts_at limit 1;
  if o_session.id is null then
    raise exception 'CLUB_CLOSED_ON_DATE' using errcode = 'P0001', hint = 'Tanggal buka berikutnya: ' || coalesce((select string_agg(d::text, ', ') from (
      select session_date d from public.club_sessions where club_id = o_club.id and status = 'open' and ends_at > now() order by session_date limit 5) z), 'belum ada jadwal');
  end if;
end $$;

-- ---------- get_available_tables ----------
create or replace function public.ai_get_available_tables(p_club_slug text, p_date date, p_guests int default null, p_budget bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare x record; v_items jsonb; v_total int;
begin
  select * into x from public._club_session(p_club_slug, p_date);
  select count(*), coalesce(jsonb_agg(q.j order by q.ms, q.code) filter (where q.rn <= 12), '[]'::jsonb) into v_total, v_items from (
    select t.code, round(t.min_spend * (x.o_session).min_spend_multiplier)::bigint ms, row_number() over (order by t.min_spend, t.code) rn,
      jsonb_build_object('table_code', t.code, 'category', t.category, 'capacity', t.capacity,
        'min_spend_text', public._rp(round(t.min_spend * (x.o_session).min_spend_multiplier)::bigint),
        'deposit_text', public._rp(round(t.deposit_amount * (x.o_session).min_spend_multiplier)::bigint)) j
    from public.get_table_availability((x.o_session).id) a join public.club_tables t on t.id = a.table_id
    where a.status = 'available' and (p_guests is null or t.capacity >= p_guests)
      and (p_budget is null or round(t.min_spend * (x.o_session).min_spend_multiplier) <= p_budget)) q;
  return jsonb_build_object('club', (x.o_club).name, 'club_slug', (x.o_club).slug, 'date', p_date, 'opens_text', public._wib((x.o_session).starts_at), 'closes_text', public._wib((x.o_session).ends_at),
    'available_count', v_total, 'tables', v_items, 'largest_capacity', (select max(capacity) from public.club_tables where club_id = (x.o_club).id and is_active),
    'checked_at_text', public._wib(now()), 'is_demo', (x.o_club).is_demo);
end $$;

-- ---------- get_table_pricing ----------
create or replace function public.ai_get_table_pricing(p_club_slug text, p_date date, p_table_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare x record; t public.club_tables; v_status text; m numeric;
begin
  select * into x from public._club_session(p_club_slug, p_date);
  select * into t from public.club_tables where club_id = (x.o_club).id and code = upper(btrim(p_table_code)) and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND' using errcode = 'P0001'; end if;
  m := (x.o_session).min_spend_multiplier;
  select a.status into v_status from public.get_table_availability((x.o_session).id) a where a.table_id = t.id;
  return jsonb_build_object('club', (x.o_club).name, 'club_slug', (x.o_club).slug, 'date', p_date, 'table_code', t.code, 'category', t.category, 'capacity', t.capacity,
    'available', v_status = 'available', 'min_spend', round(t.min_spend * m)::bigint, 'min_spend_text', public._rp(round(t.min_spend * m)::bigint),
    'deposit', round(t.deposit_amount * m)::bigint, 'deposit_text', public._rp(round(t.deposit_amount * m)::bigint),
    'note', 'Deposit dibayar di muka untuk mengunci meja. Minimum spend adalah belanja minimum di tempat.',
    'hold_minutes', (x.o_club).hold_minutes, 'cancellation_policy', (x.o_club).cancellation_policy, 'min_age', (x.o_club).min_age, 'is_demo', (x.o_club).is_demo);
end $$;

-- ---------- create_reservation ----------
-- Akun pelanggan: dibuat Edge Function (Auth Admin API) lalu ditautkan di sini. Nomor sudah terbukti milik pelanggan karena pesan datang dari WhatsApp.
create or replace function public.wa_account_for(p_conversation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.customers; v_user uuid;
begin
  select cu.* into c from public.customers cu join public.conversations v on v.customer_id = cu.id where v.id = p_conversation_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_user := c.user_id;
  if v_user is null and c.wa_phone is not null then
    select u.id into v_user from auth.users u where u.phone = c.wa_phone and u.phone_confirmed_at is not null;
  end if;
  return jsonb_build_object('customer_id', c.id, 'user_id', v_user, 'linked', c.user_id is not null, 'phone', c.wa_phone, 'name', c.display_name);
end $$;

create or replace function public.wa_link_account(p_customer_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_phone text;
begin
  update public.customers set user_id = p_user_id where id = p_customer_id and user_id is null returning wa_phone into v_phone;
  update public.profiles set phone = '+' || v_phone where id = p_user_id and phone is null and v_phone is not null;
end $$;

-- p_expected_deposit = angka yang sudah disetujui pelanggan. Bila harga berubah, booking ditolak dan harga baru dikembalikan.
create or replace function public.ai_create_reservation(p_conversation_id uuid, p_token uuid, p_club_slug text, p_date date, p_table_code text, p_guests int,
  p_contact_name text, p_expected_deposit bigint, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.customers; v public.conversations; q jsonb; x record; t public.club_tables; v_key text; r jsonb; v_id uuid;
begin
  select cu.* into c from public.customers cu join public.conversations cv on cv.customer_id = cu.id where cv.id = p_conversation_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if c.user_id is null then raise exception 'ACCOUNT_REQUIRED' using errcode = 'P0001'; end if;
  -- admin mengambil alih saat AI masih bekerja → AI tidak boleh lagi membuat pesanan
  select * into v from public.conversations where id = p_conversation_id for update;
  if p_token is null or v.lock_token is distinct from p_token then raise exception 'TURN_LOST' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_contact_name, ''))) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;

  q := public.ai_get_table_pricing(p_club_slug, p_date, p_table_code);
  select * into x from public._club_session(p_club_slug, p_date);
  select * into t from public.club_tables where club_id = (x.o_club).id and code = q ->> 'table_code';
  -- Uji coba dari dashboard tidak boleh mengunci meja klub sungguhan
  if v.channel = 'playground' and not (x.o_club).is_demo then raise exception 'TEST_CHANNEL_REAL_CLUB' using errcode = 'P0001'; end if;

  -- Pesanan aktif yang sama tidak dibuat dua kali (AI atau webhook mengulang)
  select b.id into v_id from public.bookings b join public.inventory_holds h on h.booking_id = b.id
    where b.customer_id = c.user_id and b.session_id = (x.o_session).id and h.table_id = t.id and h.state in ('active', 'converted')
      and b.status in ('held', 'awaiting_payment', 'confirmed') and (b.hold_expires_at is null or b.hold_expires_at > now()) limit 1;
  if v_id is not null then return public._ai_booking(v_id) || jsonb_build_object('already_existed', true); end if;

  if p_expected_deposit is distinct from (q ->> 'deposit')::bigint then
    return jsonb_build_object('error', 'PRICE_CHANGED', 'message', 'Deposit berbeda dari yang disetujui pelanggan. Sampaikan harga ini dan minta persetujuan lagi.', 'current', q);
  end if;
  if (select count(*) from public.bookings where conversation_id = p_conversation_id and created_at > now() - interval '24 hours') >= 6 then
    raise exception 'DAILY_RESERVATION_LIMIT' using errcode = 'P0001';
  end if;

  v_key := 'wa-' || md5(p_conversation_id::text || (x.o_session).id::text || t.id::text
    || (select count(*) from public.bookings b where b.customer_id = c.user_id and b.session_id = (x.o_session).id)::text);
  perform public._act_as(c.user_id);
  perform set_config('venovia.conversation_id', p_conversation_id::text, true);
  r := public.hold_table((x.o_session).id, t.id, p_guests, v_key, left(btrim(p_contact_name), 120), case when c.wa_phone is not null then '+' || c.wa_phone end, left(p_notes, 500));
  v_id := (r ->> 'booking_id')::uuid;
  perform set_config('venovia.conversation_id', '', true);
  return public._ai_booking(v_id) || jsonb_build_object('already_existed', false);
end $$;

-- ---------- get_booking_status / check_payment_status ----------
create or replace function public._ai_booking(p_booking uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('booking_id', b.id, 'reference', b.reference, 'type', b.pillar, 'status', b.status,
    'status_text', case b.status when 'held' then 'Ditahan sementara, BELUM terkonfirmasi. Menunggu deposit.' when 'awaiting_payment' then 'BELUM terkonfirmasi. Menunggu pembayaran.'
      when 'confirmed' then 'Terkonfirmasi' when 'pending' then 'Menunggu persetujuan pengelola' when 'expired' then 'Kedaluwarsa, sudah dilepas' when 'cancelled' then 'Dibatalkan'
      when 'completed' then 'Selesai' when 'refunded' then 'Dana dikembalikan' else b.status::text end,
    'is_confirmed', b.status in ('confirmed', 'completed'),
    'place', coalesce(v.name, c.name, e.title), 'items', (select jsonb_agg(i.description) from public.booking_items i where i.booking_id = b.id),
    'starts_at_text', public._wib(b.starts_at), 'guests', b.guest_count, 'contact_name', b.contact_name,
    'min_spend_text', case when b.min_spend > 0 then public._rp(b.min_spend) end, 'due_now_text', public._rp(b.amount_due_now), 'paid_text', public._rp(b.amount_paid),
    'pay_before_text', case when b.status in ('held', 'awaiting_payment') then public._wib(b.hold_expires_at) end))
  from public.bookings b left join public.venues v on v.id = b.venue_id left join public.clubs c on c.id = b.club_id left join public.events e on e.id = b.event_id
  where b.id = p_booking
$$;

-- Pesanan milik pelanggan di percakapan ini. Pesanan website dengan nomor kontak yang sama hanya terlihat bila kodenya disebutkan.
create or replace function public._ai_owned_bookings(p_conversation uuid, p_reference text)
returns setof uuid language sql stable set search_path = '' as $$
  select b.id from public.conversations v join public.customers cu on cu.id = v.customer_id
    join public.bookings b on b.customer_id = cu.user_id or b.conversation_id = v.id
      or (p_reference is not null and cu.wa_phone is not null and public._wa_digits(b.contact_phone) = cu.wa_phone)
  where v.id = p_conversation and (p_reference is null or b.reference = upper(btrim(p_reference)))
  order by b.created_at desc limit 5
$$;

create or replace function public.ai_get_booking_status(p_conversation_id uuid, p_reference text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb; r record;
begin
  for r in select x id from public._ai_owned_bookings(p_conversation_id, nullif(btrim(p_reference), '')) x loop perform public._expire_booking_if_due(r.id); end loop;
  select coalesce(jsonb_agg(public._ai_booking(x)), '[]'::jsonb) into v from public._ai_owned_bookings(p_conversation_id, nullif(btrim(p_reference), '')) x;
  if jsonb_array_length(v) = 0 then
    return jsonb_build_object('bookings', v, 'message', 'Tidak ada pesanan yang cocok dengan nomor WhatsApp ini. Jangan sebutkan apakah kode itu milik orang lain.');
  end if;
  return jsonb_build_object('bookings', v);
end $$;

create or replace function public.ai_check_payment_status(p_conversation_id uuid, p_reference text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select x into v from public._ai_owned_bookings(p_conversation_id, nullif(btrim(p_reference), '')) x limit 1;
  if v is null then return jsonb_build_object('error', 'NOT_FOUND', 'message', 'Tidak ada pesanan yang cocok dengan nomor WhatsApp ini.'); end if;
  return (select jsonb_build_object('reference', b.reference, 'booking_status', b.status, 'is_paid', b.amount_paid >= b.amount_due_now and b.amount_paid > 0,
    'paid_text', public._rp(b.amount_paid), 'due_now_text', public._rp(b.amount_due_now),
    'payments', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', p.status, 'amount_text', public._rp(p.amount), 'method', p.method, 'payment_link', case when p.status = 'pending' then p.checkout_url end,
      'expires_text', case when p.status = 'pending' then public._wib(p.expires_at) end, 'paid_at_text', public._wib(p.paid_at))) order by p.created_at desc)
      from public.payments p where p.booking_id = b.id), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('status', f.status, 'amount_text', public._rp(f.amount))) from public.refunds f where f.booking_id = b.id), '[]'::jsonb))
    from public.bookings b where b.id = v);
end $$;

-- Siapkan pembayaran untuk booking dari percakapan ini (jumlah tetap ditentukan database)
create or replace function public.wa_prepare_payment(p_conversation_id uuid, p_booking_id uuid, p_provider text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select customer_id into v_user from public.bookings where id = p_booking_id and conversation_id = p_conversation_id;
  if v_user is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public._act_as(v_user);
  return public.prepare_payment(p_booking_id, p_provider);
end $$;

-- ====================================================================================================
-- Kabar otomatis ke WhatsApp: hanya dari perubahan status yang sah di database
-- ====================================================================================================
create or replace function public.wa_booking_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare b public.bookings; v public.conversations; v_place text; v_body text; v_items text;
begin
  if new.booking_id is null or new.type not in ('booking_confirmed', 'booking_expired', 'booking_cancelled', 'refund_completed') then return new; end if;
  select * into b from public.bookings where id = new.booking_id;
  if b.conversation_id is null or b.customer_id <> new.user_id then return new; end if;
  select * into v from public.conversations where id = b.conversation_id;
  if not found then return new; end if;
  select name into v_place from public.clubs where id = b.club_id;
  select string_agg(description, ', ') into v_items from public.booking_items where booking_id = b.id;
  v_body := case new.type
    when 'booking_confirmed' then '*Reservasi terkonfirmasi* ✅' || E'\n\nKode: ' || b.reference || E'\nTempat: ' || coalesce(v_place, '-') || E'\n' || coalesce(regexp_replace(v_items, '^Deposit meja ', 'Meja: '), '')
      || E'\nWaktu: ' || public._wib(b.starts_at) || E'\nTamu: ' || coalesce(b.guest_count::text, '-') || E'\nDeposit dibayar: ' || public._rp(b.amount_paid)
      || case when b.min_spend > 0 then E'\nMinimum spend: ' || public._rp(b.min_spend) else '' end || E'\n\nTunjukkan QR ini saat datang:\n{{pass_link}}'
    when 'booking_expired' then 'Waktu pembayaran untuk ' || b.reference || ' sudah habis, jadi mejanya dilepas. Kalau masih berminat, balas pesan ini dan saya cek lagi ketersediaannya.'
    when 'booking_cancelled' then 'Pesanan ' || b.reference || ' sudah dibatalkan.'
    else 'Pengembalian dana untuk ' || b.reference || ' sudah selesai diproses.' end;
  insert into public.messages (conversation_id, direction, sender, body, status, booking_id)
  values (v.id, 'out', 'system', v_body, case when v.channel = 'playground' then 'sent' else 'queued' end, b.id);
  update public.conversations set last_message_at = now() where id = v.id;
  return new;
end $$;
create trigger notifications_whatsapp after insert on public.notifications for each row execute function public.wa_booking_message();

-- ---------- Hak akses: semua fungsi di atas hanya untuk server ----------
do $$ declare f text; begin
  foreach f in array array['_rp(bigint)', '_wa_digits(text)', '_wib(timestamptz)', '_act_as(uuid)', '_ai_block_reason(uuid)', '_wa_customer(text,text,text)',
    'wa_ingest_message(text,text,text,text,text,text,jsonb,timestamptz)', 'wa_record_app_reply(text,text,text,text,text,timestamptz)', 'wa_update_status(text,text,text)',
    'wa_claim_turn(uuid,bigint)', 'bookings_set_conversation()', 'wa_ai_reply(uuid,uuid,bigint,text)', 'wa_finish_turn(uuid,uuid,text)', 'wa_pending_turns(int)',
    'wa_finish_send(bigint,text,text,boolean)', 'wa_claim_outbox(int)', '_handover(uuid,text,boolean)', 'ai_handover_to_admin(uuid,text)', 'ai_log(jsonb)',
    'ai_search_venues(text,text,text,date,int,bigint)', 'ai_get_venue_details(text,text)', '_club_session(text,date)', 'ai_get_available_tables(text,date,int,bigint)',
    'ai_get_table_pricing(text,date,text)', 'wa_account_for(uuid)', 'wa_link_account(uuid,uuid)', 'ai_create_reservation(uuid,uuid,text,date,text,int,text,bigint,text)',
    '_ai_booking(uuid)', '_ai_owned_bookings(uuid,text)', 'ai_get_booking_status(uuid,text)', 'ai_check_payment_status(uuid,text)', 'wa_prepare_payment(uuid,uuid,text)', 'wa_booking_message()'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;
