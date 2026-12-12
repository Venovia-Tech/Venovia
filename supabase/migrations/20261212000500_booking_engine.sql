-- VENOVIA — Migrasi 5: mesin booking (server-side)
-- Prinsip:
--  * Harga & total SELALU dihitung di sini, bukan dari browser.
--  * Kunci inventaris dijamin constraint database (unique / exclusion) + row lock, jadi aman dari rebutan.
--  * Pembuatan booking idempoten: klik ganda / retry dengan idempotency_key yang sama → booking yang sama.
--  * Status "lunas" hanya dari event pembayaran yang terverifikasi (process_payment_event), bukan dari browser.

-- ---------- Helper internal ----------
create or replace function public._trusted()
returns void language sql set search_path = '' as $$
  select set_config('venovia.trusted', 'on', true); select null::void
$$;

create or replace function public._require_user()
returns uuid language plpgsql stable set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'AUTH_REQUIRED' using errcode = '28000', hint = 'Silakan masuk terlebih dahulu'; end if;
  return v;
end $$;

create or replace function public._new_reference()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- tanpa 0/O/1/I
  bytes bytea; ref text;
begin
  loop
    bytes := extensions.gen_random_bytes(8);
    ref := 'VNV-';
    for i in 0..7 loop ref := ref || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.bookings where reference = ref);
  end loop;
  return ref;
end $$;

create or replace function public._log_status(p_booking uuid, p_from public.booking_status, p_to public.booking_status, p_note text default null)
returns void language sql set search_path = '' as $$
  insert into public.booking_status_history (booking_id, from_status, to_status, actor_id, note)
  values (p_booking, p_from, p_to, auth.uid(), p_note)
$$;

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_booking uuid)
returns void language sql set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link, booking_id, email_status)
  values (p_user, p_type, p_title, p_body, p_link, p_booking, 'queued')
$$;

create or replace function public._notify_partner(p_partner uuid, p_type text, p_title text, p_body text, p_booking uuid)
returns void language sql set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link, booking_id, email_status)
  select m.user_id, p_type, p_title, p_body, 'mitra/booking.html?id=' || p_booking, p_booking, 'queued'
  from public.partner_members m where m.partner_id = p_partner and m.role in ('owner', 'manager')
$$;

-- Lepas hold sebuah booking (mengembalikan kuota tiket GA/kursi bernomor)
create or replace function public._release_holds(p_booking uuid, p_state public.hold_state)
returns void language plpgsql set search_path = '' as $$
declare r record;
begin
  perform public._trusted();
  for r in
    select category_id, sum(quantity) q from public.inventory_holds
    where booking_id = p_booking and state in ('active', 'converted') and kind in ('ga', 'seat')
    group by category_id order by category_id
  loop
    update public.ticket_categories set quantity_allocated = quantity_allocated - r.q where id = r.category_id;
  end loop;
  update public.inventory_holds set state = p_state, released_at = now()
  where booking_id = p_booking and state in ('active', 'converted');
end $$;

-- Kedaluwarsakan satu booking jika masa tahannya habis dan belum dibayar
create or replace function public._expire_booking_if_due(p_booking uuid)
returns boolean language plpgsql set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update skip locked;
  if not found then return false; end if;
  if b.status not in ('held', 'awaiting_payment') or b.hold_expires_at is null or b.hold_expires_at > now() then
    return false;
  end if;
  perform public._release_holds(b.id, 'expired');
  update public.bookings set status = 'expired' where id = b.id;
  update public.payments set status = 'expired' where booking_id = b.id and status = 'pending';
  perform public._log_status(b.id, b.status, 'expired', 'Waktu tahan habis');
  perform public._notify(b.customer_id, 'booking_expired', 'Waktu pembayaran habis',
    'Pesanan ' || b.reference || ' kedaluwarsa dan inventaris sudah dilepas.', 'saya/', b.id);
  return true;
end $$;

-- Dipanggil cron tiap menit (lihat docs) dan juga sebelum setiap penahanan baru.
create or replace function public.expire_stale_bookings()
returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; r record;
begin
  for r in select id from public.bookings
           where status in ('held', 'awaiting_payment') and hold_expires_at < now()
           order by hold_expires_at limit 500
  loop
    if public._expire_booking_if_due(r.id) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Batas anti-penimbunan: maks. 3 booking yang sedang ditahan per pelanggan
create or replace function public._check_active_hold_limit(p_user uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.bookings where customer_id = p_user and status in ('held', 'awaiting_payment')
      and hold_expires_at > now()) >= 3 then
    raise exception 'TOO_MANY_ACTIVE_HOLDS' using errcode = 'P0001',
      hint = 'Selesaikan atau batalkan pesanan yang sedang ditahan terlebih dahulu';
  end if;
end $$;

create or replace function public._booking_result(p_booking uuid, p_replayed boolean default false)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'booking_id', b.id, 'reference', b.reference, 'status', b.status, 'pillar', b.pillar,
    'subtotal', b.subtotal, 'min_spend', b.min_spend, 'amount_due_now', b.amount_due_now,
    'hold_expires_at', b.hold_expires_at, 'replayed', p_replayed)
  from public.bookings b where b.id = p_booking
$$;

-- ---------- Tiket / pass ----------
create or replace function public._issue_pass(p_booking uuid, p_kind text, p_label text, p_item uuid default null,
  p_event uuid default null, p_session uuid default null, p_space uuid default null,
  p_category uuid default null, p_seat uuid default null, p_holder text default null)
returns uuid language plpgsql set search_path = '' as $$
declare v_token text; v_id uuid;
begin
  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into public.tickets (booking_id, booking_item_id, kind, event_id, session_id, space_id, category_id, seat_id, label, holder_name, token_hash)
  values (p_booking, p_item, p_kind, p_event, p_session, p_space, p_category, p_seat, p_label, p_holder,
          extensions.digest(v_token, 'sha256'))
  returning id into v_id;
  insert into public.ticket_secrets (ticket_id, token) values (v_id, v_token);
  return v_id;
end $$;

-- ---------- Komisi ----------
create or replace function public._create_commission(p_booking uuid)
returns void language plpgsql set search_path = '' as $$
declare b public.bookings; r public.commission_rules; v_base bigint; v_amt bigint;
begin
  select * into b from public.bookings where id = p_booking;
  select * into r from public.commission_rules c
  where c.pillar = b.pillar and (c.partner_id = b.partner_id or c.partner_id is null)
    and c.active_from <= now() and (c.active_until is null or c.active_until > now())
  order by (c.partner_id is null), c.active_from desc limit 1;
  if not found then return; end if; -- belum ada aturan (mis. tiket acara) → tidak ada komisi
  v_base := case r.basis when 'deposit' then b.amount_due_now when 'min_spend' then b.min_spend else b.subtotal end;
  v_amt := (v_base * r.rate_bps) / 10000;
  if r.cap_amount is not null then v_amt := least(v_amt, r.cap_amount); end if;
  insert into public.commissions (booking_id, partner_id, pillar, rule_id, base_amount, rate_bps, cap_amount, amount)
  values (b.id, b.partner_id, b.pillar, r.id, v_base, r.rate_bps, r.cap_amount, v_amt)
  on conflict (booking_id) do nothing;
end $$;

-- ---------- Konfirmasi (setelah pembayaran terverifikasi, atau gratis) ----------
create or replace function public._confirm_booking(p_booking uuid, p_paid bigint)
returns text language plpgsql set search_path = '' as $$
declare b public.bookings; it record; v_label text; v_n int;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.status = 'confirmed' then
    update public.bookings set amount_paid = amount_paid + p_paid where id = b.id; -- mis. pelunasan venue
    return 'already_confirmed';
  end if;
  if b.status not in ('held', 'awaiting_payment') then return 'not_confirmable:' || b.status; end if;
  -- hold harus masih aktif (belum dilepas). Jika masa tahan lewat tapi belum dilepas, tetap sah: uang datang sebelum dilepas.
  if exists (select 1 from public.inventory_holds where booking_id = b.id and state <> 'active') then
    return 'holds_lost';
  end if;
  update public.inventory_holds set state = 'converted', expires_at = null where booking_id = b.id and state = 'active';
  update public.bookings set status = 'confirmed', confirmed_at = now(), hold_expires_at = null,
    amount_paid = amount_paid + p_paid where id = b.id;
  perform public._log_status(b.id, b.status, 'confirmed', case when p_paid > 0 then 'Pembayaran terverifikasi' else 'Tanpa pembayaran' end);

  -- Terbitkan pass/QR
  if b.pillar = 'event_ticket' then
    for it in select bi.*, s.section, s.row_label, s.seat_number, tc.name cat_name
              from public.booking_items bi
              join public.ticket_categories tc on tc.id = bi.category_id
              left join public.seats s on s.id = bi.seat_id
              where bi.booking_id = b.id and bi.item_type in ('ticket_ga', 'ticket_seat')
    loop
      for v_n in 1..it.quantity loop
        v_label := it.cat_name || case when it.seat_id is not null
          then ' · ' || it.section || '-' || it.row_label || '-' || it.seat_number else '' end;
        perform public._issue_pass(b.id, 'event_ticket', v_label, it.id, b.event_id, null, null, it.category_id, it.seat_id, b.contact_name);
      end loop;
    end loop;
  elsif b.pillar = 'table_reservation' then
    select 'Meja ' || t.code into v_label from public.booking_items bi join public.club_tables t on t.id = bi.table_id
      where bi.booking_id = b.id limit 1;
    perform public._issue_pass(b.id, 'table_pass', v_label, null, null, b.session_id, null, null, null, b.contact_name);
  else
    perform public._issue_pass(b.id, 'venue_pass', 'Sewa venue', null, null, null, b.space_id, null, null, b.contact_name);
  end if;

  perform public._create_commission(b.id);
  perform public._notify(b.customer_id, 'booking_confirmed', 'Pesanan terkonfirmasi',
    'Pesanan ' || b.reference || ' sudah terkonfirmasi. QR ada di halaman Aktivitas saya.', 'saya/', b.id);
  perform public._notify_partner(b.partner_id, 'partner_booking_confirmed', 'Booking baru terkonfirmasi',
    'Pesanan ' || b.reference || ' sudah dibayar/terkonfirmasi.', b.id);
  return 'confirmed';
end $$;

-- ---------- PILAR 2: Reservasi meja ----------
create or replace function public.hold_table(
  p_session_id uuid, p_table_id uuid, p_guest_count int, p_idempotency_key text,
  p_contact_name text default null, p_contact_phone text default null, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_existing uuid; s public.club_sessions; c public.clubs; t public.club_tables;
  v_min bigint; v_dep bigint; v_id uuid; r record;
begin
  select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
  if found then return public._booking_result(v_existing, true); end if;

  select * into s from public.club_sessions where id = p_session_id;
  if not found or s.status <> 'open' or s.ends_at <= now() then raise exception 'SESSION_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  select * into c from public.clubs where id = s.club_id;
  if c.status <> 'published' then raise exception 'LISTING_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  select * into t from public.club_tables where id = p_table_id and club_id = c.id and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_guest_count is null or p_guest_count < 1 or p_guest_count > t.capacity then
    raise exception 'GUEST_COUNT_INVALID' using errcode = 'P0001', hint = 'Maks. ' || t.capacity || ' tamu untuk meja ini';
  end if;
  if exists (select 1 from public.club_table_blocks where table_id = t.id and session_id = s.id) then
    raise exception 'TABLE_UNAVAILABLE' using errcode = 'P0001';
  end if;
  perform public._check_active_hold_limit(v_user);

  -- lepaskan hold kedaluwarsa yang menghalangi meja ini
  for r in select h.booking_id from public.inventory_holds h
           where h.kind = 'table' and h.table_id = t.id and h.session_id = s.id and h.state = 'active' and h.expires_at <= now()
  loop perform public._expire_booking_if_due(r.booking_id); end loop;

  v_min := round(t.min_spend * s.min_spend_multiplier);
  v_dep := round(t.deposit_amount * s.min_spend_multiplier);

  insert into public.bookings (reference, customer_id, partner_id, pillar, status, idempotency_key, club_id, session_id,
    starts_at, ends_at, guest_count, contact_name, contact_phone, notes, subtotal, min_spend, amount_due_now, hold_expires_at)
  values (public._new_reference(), v_user, c.partner_id, 'table_reservation', 'held', p_idempotency_key, c.id, s.id,
    s.starts_at, s.ends_at, p_guest_count, p_contact_name, p_contact_phone, p_notes, v_dep, v_min, v_dep,
    now() + make_interval(mins => c.hold_minutes))
  on conflict (customer_id, idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then -- permintaan paralel dengan kunci sama
    select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
    return public._booking_result(v_existing, true);
  end if;

  insert into public.booking_items (booking_id, item_type, table_id, description, quantity, unit_price, amount)
  values (v_id, 'table', t.id, 'Deposit meja ' || t.code || ' (min. belanja Rp' || v_min || ')', 1, v_dep, v_dep);

  begin
    insert into public.inventory_holds (booking_id, kind, table_id, session_id, expires_at)
    values (v_id, 'table', t.id, s.id, now() + make_interval(mins => c.hold_minutes));
  exception when unique_violation then
    raise exception 'TABLE_UNAVAILABLE' using errcode = 'P0001', hint = 'Meja ini baru saja dipesan orang lain';
  end;
  perform public._log_status(v_id, null, 'held', 'Meja ditahan');

  if v_dep = 0 then perform public._confirm_booking(v_id, 0); end if;
  return public._booking_result(v_id);
end $$;

-- ---------- PILAR 3: Tiket acara ----------
-- p_items: [{"category_id": "...", "quantity": 2}] untuk tiket tanpa kursi
-- p_seat_ids: kursi bernomor yang dipilih
create or replace function public.hold_tickets(
  p_event_id uuid, p_items jsonb, p_seat_ids uuid[], p_idempotency_key text,
  p_contact_name text default null, p_contact_phone text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_existing uuid; e public.events; v_id uuid; v_total_qty int := 0; v_subtotal bigint := 0;
  r record; tc public.ticket_categories; v_expires timestamptz; v_seats uuid[] := coalesce(p_seat_ids, '{}');
begin
  select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
  if found then return public._booking_result(v_existing, true); end if;

  select * into e from public.events where id = p_event_id;
  if not found or e.status <> 'published' or e.starts_at <= now()
     or (e.sales_start is not null and e.sales_start > now()) or (e.sales_end is not null and e.sales_end <= now()) then
    raise exception 'EVENT_NOT_ON_SALE' using errcode = 'P0001';
  end if;
  if p_items is not null and jsonb_typeof(p_items) <> 'array' then raise exception 'ITEMS_INVALID' using errcode = 'P0001'; end if;
  if array_length(v_seats, 1) is not null and (select count(distinct x) from unnest(v_seats) x) <> array_length(v_seats, 1) then
    raise exception 'DUPLICATE_SEAT' using errcode = 'P0001';
  end if;
  perform public._check_active_hold_limit(v_user);
  v_expires := now() + make_interval(mins => e.hold_minutes);

  -- lepaskan hold kedaluwarsa pada acara ini
  for r in select distinct h.booking_id from public.inventory_holds h
           join public.ticket_categories c on c.id = h.category_id
           where c.event_id = e.id and h.state = 'active' and h.expires_at <= now()
  loop perform public._expire_booking_if_due(r.booking_id); end loop;

  insert into public.bookings (reference, customer_id, partner_id, pillar, status, idempotency_key, event_id,
    starts_at, ends_at, contact_name, contact_phone, hold_expires_at)
  values (public._new_reference(), v_user, e.partner_id, 'event_ticket', 'held', p_idempotency_key, e.id,
    e.starts_at, e.ends_at, p_contact_name, p_contact_phone, v_expires)
  on conflict (customer_id, idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
    return public._booking_result(v_existing, true);
  end if;

  -- Gabungkan permintaan per kategori: GA dari p_items, kursi dari p_seat_ids. Kunci kategori urut id (hindari deadlock).
  for r in
    with ga as (
      select (x ->> 'category_id')::uuid cid, sum((x ->> 'quantity')::int) q
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x group by 1),
    st as (select s.category_id cid, count(*)::int q from public.seats s where s.id = any (v_seats) group by 1)
    select coalesce(ga.cid, st.cid) cid, coalesce(ga.q, 0) ga_q, coalesce(st.q, 0) seat_q
    from ga full join st on st.cid = ga.cid order by 1
  loop
    select * into tc from public.ticket_categories where id = r.cid and event_id = e.id and is_active for update;
    if not found then raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0001'; end if;
    if (tc.sales_start is not null and tc.sales_start > now()) or (tc.sales_end is not null and tc.sales_end <= now()) then
      raise exception 'CATEGORY_NOT_ON_SALE' using errcode = 'P0001';
    end if;
    if r.ga_q < 0 or (r.ga_q > 0 and tc.is_seated) or (r.seat_q > 0 and not tc.is_seated) then
      raise exception 'ITEMS_INVALID' using errcode = 'P0001', hint = 'Kategori bernomor harus memilih kursi';
    end if;
    if r.ga_q + r.seat_q = 0 then continue; end if;
    if r.ga_q + r.seat_q > tc.max_per_order then
      raise exception 'MAX_PER_ORDER' using errcode = 'P0001', hint = 'Maks. ' || tc.max_per_order || ' tiket ' || tc.name;
    end if;
    if tc.quantity_allocated + r.ga_q + r.seat_q > tc.quantity_total then
      raise exception 'SOLD_OUT' using errcode = 'P0001', hint = tc.name || ' habis atau sisa tidak cukup';
    end if;
    perform public._trusted();
    update public.ticket_categories set quantity_allocated = quantity_allocated + r.ga_q + r.seat_q where id = tc.id;

    if r.ga_q > 0 then
      insert into public.booking_items (booking_id, item_type, category_id, description, quantity, unit_price, amount)
      values (v_id, 'ticket_ga', tc.id, 'Tiket ' || tc.name, r.ga_q, tc.price, tc.price * r.ga_q);
      insert into public.inventory_holds (booking_id, kind, category_id, quantity, expires_at)
      values (v_id, 'ga', tc.id, r.ga_q, v_expires);
    end if;
    v_total_qty := v_total_qty + r.ga_q + r.seat_q;
    v_subtotal := v_subtotal + tc.price * (r.ga_q + r.seat_q);
  end loop;

  -- Kursi bernomor: kunci unik per kursi
  for r in select s.* from public.seats s where s.id = any (v_seats) order by s.id loop
    if r.event_id <> e.id or r.is_blocked then raise exception 'SEAT_UNAVAILABLE' using errcode = 'P0001'; end if;
    insert into public.booking_items (booking_id, item_type, category_id, seat_id, description, quantity, unit_price, amount)
    select v_id, 'ticket_seat', r.category_id, r.id, 'Kursi ' || r.section || '-' || r.row_label || '-' || r.seat_number, 1, tc2.price, tc2.price
    from public.ticket_categories tc2 where tc2.id = r.category_id;
    begin
      insert into public.inventory_holds (booking_id, kind, seat_id, category_id, expires_at)
      values (v_id, 'seat', r.id, r.category_id, v_expires);
    exception when unique_violation then
      raise exception 'SEAT_UNAVAILABLE' using errcode = 'P0001', hint = 'Kursi ' || r.section || '-' || r.row_label || '-' || r.seat_number || ' sudah diambil';
    end;
  end loop;
  if (select count(*) from public.seats where id = any (v_seats)) <> coalesce(array_length(v_seats, 1), 0) then
    raise exception 'SEAT_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_total_qty = 0 then raise exception 'ITEMS_EMPTY' using errcode = 'P0001'; end if;
  if v_total_qty > 10 then raise exception 'MAX_PER_ORDER' using errcode = 'P0001', hint = 'Maks. 10 tiket per pesanan'; end if;

  update public.bookings set subtotal = v_subtotal, amount_due_now = v_subtotal, guest_count = v_total_qty where id = v_id;
  perform public._log_status(v_id, null, 'held', 'Tiket ditahan');
  if v_subtotal = 0 then perform public._confirm_booking(v_id, 0); end if;
  return public._booking_result(v_id);
end $$;

-- ---------- PILAR 1: Sewa venue ----------
create or replace function public.quote_venue(p_space_id uuid, p_starts timestamptz, p_ends timestamptz,
  p_package_id uuid default null, p_guest_count int default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare sp public.venue_spaces; v public.venues; pk public.venue_packages;
  v_hours int; v_days int; v_cost bigint; v_dep bigint; v_cap int; v_basis text;
begin
  select * into sp from public.venue_spaces where id = p_space_id and is_active;
  if not found then raise exception 'SPACE_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v from public.venues where id = sp.venue_id;
  if v.status <> 'published' and not public.is_partner_member(v.partner_id) and not public.is_staff() then
    raise exception 'LISTING_NOT_AVAILABLE' using errcode = 'P0001';
  end if;
  if p_starts is null or p_ends is null or p_ends <= p_starts then raise exception 'PERIOD_INVALID' using errcode = 'P0001'; end if;
  if p_ends - p_starts > interval '14 days' then raise exception 'PERIOD_TOO_LONG' using errcode = 'P0001'; end if;
  v_hours := ceil(extract(epoch from (p_ends - p_starts)) / 3600.0)::int;
  if v_hours < sp.min_hours then
    raise exception 'BELOW_MIN_HOURS' using errcode = 'P0001', hint = 'Minimal ' || sp.min_hours || ' jam';
  end if;
  v_days := ceil(v_hours / 24.0)::int;
  v_cap := greatest(coalesce(sp.capacity_seated, 0), coalesce(sp.capacity_standing, 0));
  if p_guest_count is not null and v_cap > 0 and p_guest_count > v_cap then
    raise exception 'OVER_CAPACITY' using errcode = 'P0001', hint = 'Kapasitas maks. ' || v_cap;
  end if;

  if p_package_id is not null then
    select * into pk from public.venue_packages where id = p_package_id and space_id = sp.id and is_active;
    if not found then raise exception 'PACKAGE_NOT_FOUND' using errcode = 'P0001'; end if;
    v_cost := case pk.unit
      when 'per_event' then pk.price
      when 'per_day' then pk.price * v_days
      when 'per_hour' then pk.price * v_hours
      else pk.price * greatest(coalesce(p_guest_count, 0), coalesce(pk.min_pax, 1)) end;
    v_basis := 'package';
  else
    -- harga terbaik untuk pelanggan dari tarif per jam / per hari
    v_cost := least(
      case when sp.price_per_hour is not null then sp.price_per_hour * v_hours end,
      case when sp.price_per_day is not null then sp.price_per_day * v_days end);
    v_basis := case when sp.price_per_hour is not null and sp.price_per_hour * v_hours = v_cost then 'hourly' else 'daily' end;
  end if;
  v_dep := ceil(v_cost * sp.deposit_pct / 100.0)::bigint;
  return jsonb_build_object('space_id', sp.id, 'hours', v_hours, 'days', v_days, 'basis', v_basis,
    'subtotal', v_cost, 'deposit_pct', sp.deposit_pct, 'deposit', v_dep, 'balance', v_cost - v_dep,
    'requires_approval', sp.requires_approval);
end $$;

create or replace function public._space_period(p_space public.venue_spaces, p_starts timestamptz, p_ends timestamptz)
returns tstzrange language sql immutable set search_path = '' as $$
  select tstzrange(p_starts, p_ends + make_interval(mins => p_space.buffer_minutes), '[)')
$$;

create or replace function public._space_is_free(p_space public.venue_spaces, p_period tstzrange)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from public.venue_space_blocks b where b.space_id = p_space.id and b.period && p_period)
     and not exists (select 1 from public.inventory_holds h where h.kind = 'space' and h.space_id = p_space.id
                     and h.state in ('active', 'converted') and h.period && p_period
                     and (h.state = 'converted' or h.expires_at > now()))
$$;

-- Tempatkan hold ruang (dipakai saat mitra menyetujui, atau langsung jika tidak perlu persetujuan)
create or replace function public._hold_space(p_booking uuid, p_minutes int)
returns void language plpgsql set search_path = '' as $$
declare b public.bookings; sp public.venue_spaces; v_period tstzrange; r record;
begin
  select * into b from public.bookings where id = p_booking;
  select * into sp from public.venue_spaces where id = b.space_id;
  v_period := public._space_period(sp, b.starts_at, b.ends_at);
  -- Serialkan penahanan per ruang. Tanpa ini, dua insert yang bentrok pada exclusion constraint
  -- bisa saling menunggu (deadlock) alih-alih salah satunya ditolak dengan rapi.
  perform pg_advisory_xact_lock(hashtextextended('venovia:space:' || sp.id::text, 0));
  for r in select h.booking_id from public.inventory_holds h where h.kind = 'space' and h.space_id = sp.id
           and h.state = 'active' and h.expires_at <= now() and h.period && v_period
  loop perform public._expire_booking_if_due(r.booking_id); end loop;
  if exists (select 1 from public.venue_space_blocks x where x.space_id = sp.id and x.period && v_period) then
    raise exception 'SPACE_UNAVAILABLE' using errcode = 'P0001', hint = 'Tanggal diblokir oleh pengelola';
  end if;
  begin
    insert into public.inventory_holds (booking_id, kind, space_id, period, expires_at)
    values (b.id, 'space', sp.id, v_period, now() + make_interval(mins => p_minutes));
  exception when exclusion_violation then
    raise exception 'SPACE_UNAVAILABLE' using errcode = 'P0001', hint = 'Jadwal bentrok dengan booking lain';
  end;
end $$;

create or replace function public.request_venue_booking(
  p_space_id uuid, p_starts timestamptz, p_ends timestamptz, p_guest_count int, p_idempotency_key text,
  p_package_id uuid default null, p_contact_name text default null, p_contact_phone text default null, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_existing uuid; q jsonb; sp public.venue_spaces; v public.venues; v_id uuid;
begin
  select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
  if found then return public._booking_result(v_existing, true); end if;
  if p_starts < now() + interval '1 hour' then raise exception 'PERIOD_IN_PAST' using errcode = 'P0001'; end if;
  q := public.quote_venue(p_space_id, p_starts, p_ends, p_package_id, p_guest_count);
  select * into sp from public.venue_spaces where id = p_space_id;
  select * into v from public.venues where id = sp.venue_id;
  if v.status <> 'published' then raise exception 'LISTING_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  if not public._space_is_free(sp, public._space_period(sp, p_starts, p_ends)) then
    raise exception 'SPACE_UNAVAILABLE' using errcode = 'P0001', hint = 'Jadwal sudah terisi';
  end if;
  if (select count(*) from public.bookings where customer_id = v_user and status = 'pending' and pillar = 'venue_rental') >= 5 then
    raise exception 'TOO_MANY_PENDING_REQUESTS' using errcode = 'P0001';
  end if;

  insert into public.bookings (reference, customer_id, partner_id, pillar, status, idempotency_key, venue_id, space_id, package_id,
    starts_at, ends_at, guest_count, contact_name, contact_phone, notes, subtotal, amount_due_now)
  values (public._new_reference(), v_user, v.partner_id, 'venue_rental', 'pending', p_idempotency_key, v.id, sp.id, p_package_id,
    p_starts, p_ends, p_guest_count, p_contact_name, p_contact_phone, p_notes, (q ->> 'subtotal')::bigint, (q ->> 'deposit')::bigint)
  on conflict (customer_id, idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_existing from public.bookings where customer_id = v_user and idempotency_key = p_idempotency_key;
    return public._booking_result(v_existing, true);
  end if;
  insert into public.booking_items (booking_id, item_type, package_id, description, quantity, unit_price, amount)
  values (v_id, case when p_package_id is null then 'space_rental' else 'package' end, p_package_id,
    sp.name || ' (' || (q ->> 'basis') || ')', 1, (q ->> 'subtotal')::bigint, (q ->> 'subtotal')::bigint);
  perform public._log_status(v_id, null, 'pending', 'Permintaan sewa dikirim');

  if sp.requires_approval then
    perform public._notify_partner(v.partner_id, 'partner_new_request', 'Permintaan sewa baru',
      'Ada permintaan sewa ' || sp.name || ' yang menunggu persetujuan Anda.', v_id);
  else
    perform public._hold_space(v_id, 60 * 24);
    update public.bookings set status = 'held', hold_expires_at = now() + interval '24 hours' where id = v_id;
    perform public._log_status(v_id, 'pending', 'held', 'Disetujui otomatis');
  end if;
  return public._booking_result(v_id);
end $$;

-- Mitra menyetujui / menolak permintaan sewa
create or replace function public.partner_respond_venue_request(p_booking_id uuid, p_approve boolean, p_note text default null,
  p_payment_window_hours int default 48)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform public._require_user();
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or not (public.is_verified_partner_member(b.partner_id, 'manager') or public.is_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if b.status <> 'pending' or b.pillar <> 'venue_rental' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if p_payment_window_hours not between 1 and 168 then raise exception 'WINDOW_INVALID' using errcode = 'P0001'; end if;
  if p_approve then
    perform public._hold_space(b.id, p_payment_window_hours * 60);
    update public.bookings set status = 'held', partner_decision_note = p_note,
      hold_expires_at = now() + make_interval(hours => p_payment_window_hours) where id = b.id;
    perform public._log_status(b.id, 'pending', 'held', 'Disetujui mitra');
    perform public._notify(b.customer_id, 'venue_request_approved', 'Permintaan sewa disetujui',
      'Bayar deposit pesanan ' || b.reference || ' dalam ' || p_payment_window_hours || ' jam untuk mengunci tanggal.', 'saya/', b.id);
  else
    update public.bookings set status = 'cancelled', partner_decision_note = p_note, cancel_reason = 'Ditolak mitra',
      cancelled_at = now(), cancelled_by = auth.uid() where id = b.id;
    perform public._log_status(b.id, 'pending', 'cancelled', 'Ditolak mitra');
    perform public._notify(b.customer_id, 'venue_request_rejected', 'Permintaan sewa ditolak',
      'Pengelola belum bisa menerima pesanan ' || b.reference || coalesce(': ' || p_note, '.'), 'saya/', b.id);
  end if;
  return public._booking_result(b.id);
end $$;

-- ---------- Pembayaran ----------
-- Dipanggil Edge Function (dengan JWT pelanggan) sebelum membuat invoice Xendit. Jumlah ditentukan server.
create or replace function public.prepare_payment(p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); b public.bookings; v_amount bigint; v_kind text; p public.payments;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.customer_id <> v_user then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if b.status = 'confirmed' and b.pillar = 'venue_rental' and b.amount_paid < b.subtotal then
    v_amount := b.subtotal - b.amount_paid; v_kind := 'balance';
  elsif b.status in ('held', 'awaiting_payment') and b.hold_expires_at > now() then
    v_amount := b.amount_due_now - b.amount_paid;
    v_kind := case when b.amount_due_now < b.subtotal or b.pillar = 'table_reservation' then 'deposit' else 'full' end;
  else
    raise exception 'NOT_PAYABLE' using errcode = 'P0001';
  end if;
  if v_amount <= 0 then raise exception 'NOTHING_TO_PAY' using errcode = 'P0001'; end if;
  -- pakai ulang pembayaran pending yang sama (idempoten)
  select * into p from public.payments where booking_id = b.id and status = 'pending' and kind = v_kind and amount = v_amount
    order by created_at desc limit 1;
  if not found then
    insert into public.payments (booking_id, provider, external_id, kind, amount, expires_at)
    values (b.id, 'xendit', b.reference || '-' || v_kind || '-' || substr(md5(extensions.gen_random_bytes(8)::text), 1, 6),
            v_kind, v_amount, coalesce(b.hold_expires_at, now() + interval '24 hours'))
    returning * into p;
  end if;
  if b.status = 'held' then
    update public.bookings set status = 'awaiting_payment' where id = b.id;
    perform public._log_status(b.id, 'held', 'awaiting_payment', 'Menunggu pembayaran');
  end if;
  return jsonb_build_object('payment_id', p.id, 'external_id', p.external_id, 'amount', p.amount, 'kind', p.kind,
    'expires_at', p.expires_at, 'checkout_url', p.checkout_url, 'reference', b.reference);
end $$;

-- Edge Function menyimpan id invoice Xendit + URL checkout (service role saja)
create or replace function public.attach_payment_provider_ref(p_external_id text, p_provider_ref text, p_checkout_url text)
returns void language sql security definer set search_path = '' as $$
  update public.payments set provider_ref = p_provider_ref, checkout_url = p_checkout_url
  where external_id = p_external_id and status = 'pending'
$$;

-- Webhook terverifikasi → satu-satunya jalan booking menjadi "lunas". Idempoten per event_key.
create or replace function public.process_payment_event(
  p_provider text, p_event_key text, p_external_id text, p_status text, p_amount bigint,
  p_payload jsonb, p_signature_valid boolean, p_method text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_event_id bigint; p public.payments; b public.bookings; v_result text;
begin
  insert into public.payment_events (provider, event_key, payment_external_id, event_type, payload, signature_valid)
  values (p_provider, p_event_key, p_external_id, p_status, p_payload, p_signature_valid)
  on conflict (provider, event_key) do nothing returning id into v_event_id;
  if v_event_id is null then return 'duplicate'; end if;
  if not p_signature_valid then v_result := 'rejected_signature';
  else
    select * into p from public.payments where external_id = p_external_id and provider = p_provider for update;
    if not found then v_result := 'unknown_payment';
    elsif p_status = 'PAID' then
      if p.status = 'paid' then v_result := 'already_paid';
      elsif p_amount is distinct from p.amount then v_result := 'amount_mismatch';
      else
        update public.payments set status = 'paid', paid_at = now(), method = p_method, raw = p_payload where id = p.id;
        v_result := public._confirm_booking(p.booking_id, p.amount);
        if v_result in ('holds_lost') or v_result like 'not_confirmable:%' then
          -- Uang masuk tapi inventaris sudah lepas (terlambat). Jangan konfirmasi; buat refund otomatis.
          select * into b from public.bookings where id = p.booking_id for update;
          update public.bookings set amount_paid = amount_paid + p.amount where id = b.id;
          insert into public.refunds (booking_id, payment_id, amount, reason, status)
          values (b.id, p.id, p.amount, 'Pembayaran diterima setelah waktu tahan habis / pesanan batal', 'approved');
          perform public._notify(b.customer_id, 'refund_started', 'Dana akan dikembalikan',
            'Pembayaran pesanan ' || b.reference || ' masuk setelah waktu tahan habis. Dana dikembalikan penuh.', 'saya/', b.id);
          v_result := 'late_payment_refund';
        end if;
      end if;
    elsif p_status in ('EXPIRED', 'FAILED') then
      update public.payments set status = case when p_status = 'EXPIRED' then 'expired' else 'failed' end::public.payment_status, raw = p_payload
      where id = p.id and status = 'pending';
      v_result := 'marked_' || lower(p_status);
    else v_result := 'ignored_status';
    end if;
  end if;
  update public.payment_events set processed_at = now(), process_result = v_result where id = v_event_id;
  return v_result;
end $$;

-- ---------- Pembatalan ----------
create or replace function public.cancel_booking(p_booking_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); b public.bookings; v_is_customer boolean; v_is_partner boolean;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_is_customer := b.customer_id = v_user;
  v_is_partner := public.is_partner_member(b.partner_id, 'manager');
  if not (v_is_customer or v_is_partner or public.is_staff(array['admin', 'support']::public.staff_role[])) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if b.status not in ('pending', 'held', 'awaiting_payment', 'confirmed') then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_reason, '')) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if b.status = 'confirmed' and b.starts_at is not null and b.starts_at <= now() and not public.is_admin() then
    raise exception 'ALREADY_STARTED' using errcode = 'P0001';
  end if;

  perform public._release_holds(b.id, 'released');
  update public.tickets set status = 'void', voided_at = now() where booking_id = b.id and status = 'valid';
  update public.commissions set status = 'void' where booking_id = b.id and status = 'pending';
  update public.payments set status = 'expired' where booking_id = b.id and status = 'pending';
  update public.bookings set status = 'cancelled', cancel_reason = p_reason, cancelled_at = now(), cancelled_by = v_user where id = b.id;
  perform public._log_status(b.id, b.status, 'cancelled', p_reason);

  if b.amount_paid - b.amount_refunded > 0 then
    -- Jumlah refund ditetapkan admin/mitra sesuai kebijakan pembatalan; di sini dibuat permintaannya.
    insert into public.refunds (booking_id, amount, reason, status, requested_by)
    values (b.id, b.amount_paid - b.amount_refunded, p_reason,
            case when v_is_partner then 'approved' else 'requested' end, v_user);
  end if;
  perform public._notify(b.customer_id, 'booking_cancelled', 'Pesanan dibatalkan', 'Pesanan ' || b.reference || ' dibatalkan.', 'saya/', b.id);
  perform public._notify_partner(b.partner_id, 'partner_booking_cancelled', 'Pesanan dibatalkan', 'Pesanan ' || b.reference || ' dibatalkan.', b.id);
  return public._booking_result(b.id);
end $$;

-- ---------- Check-in (pemindaian QR oleh staf mitra) ----------
create or replace function public.check_in(p_token text, p_device text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); t public.tickets; b public.bookings; v_result text;
  v_start timestamptz; v_end timestamptz;
begin
  -- batas laju: maks 60 pemindaian gagal per menit per pengguna (anti tebak-tebakan)
  if (select count(*) from public.checkins where scanned_by = v_user and result <> 'ok' and created_at > now() - interval '1 minute') >= 60 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.partner_members where user_id = v_user) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into t from public.tickets where token_hash = extensions.digest(coalesce(p_token, ''), 'sha256') for update;
  if not found then
    insert into public.checkins (scanned_by, result, device) values (v_user, 'invalid', p_device);
    return jsonb_build_object('result', 'invalid');
  end if;
  select * into b from public.bookings where id = t.booking_id;
  if not public.is_partner_member(b.partner_id) then
    insert into public.checkins (ticket_id, scanned_by, result, device) values (t.id, v_user, 'wrong_venue', p_device);
    return jsonb_build_object('result', 'wrong_venue');
  end if;
  v_start := coalesce(b.starts_at, now()) - interval '4 hours';
  v_end := coalesce(b.ends_at, b.starts_at + interval '12 hours', now() + interval '1 hour');
  v_result := case
    when t.status = 'void' then 'void'
    when t.status = 'used' then 'already_used'
    when b.status not in ('confirmed', 'completed') then 'unpaid'
    when now() < v_start or now() > v_end then 'not_today'
    else 'ok' end;
  insert into public.checkins (ticket_id, booking_id, partner_id, scanned_by, result, device)
  values (t.id, b.id, b.partner_id, v_user, v_result, p_device);
  if v_result = 'ok' then
    update public.tickets set status = 'used', used_at = now() where id = t.id;
    -- komisi meja & tiket diakui saat tamu benar-benar datang
    if b.pillar in ('table_reservation', 'event_ticket') then
      update public.commissions set status = 'earned', earned_at = now() where booking_id = b.id and status = 'pending';
    end if;
  end if;
  return jsonb_build_object('result', v_result, 'label', t.label, 'holder', t.holder_name, 'reference', b.reference,
    'used_at', t.used_at, 'guest_count', b.guest_count);
end $$;

-- Mitra menandai sewa venue/acara sudah terlaksana → komisi venue diakui
create or replace function public.complete_booking(p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform public._require_user();
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or not (public.is_partner_member(b.partner_id, 'manager') or public.is_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if b.status <> 'confirmed' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if b.starts_at > now() then raise exception 'NOT_STARTED' using errcode = 'P0001'; end if;
  update public.bookings set status = 'completed', completed_at = now() where id = b.id;
  update public.commissions set status = 'earned', earned_at = coalesce(earned_at, now()) where booking_id = b.id and status = 'pending';
  perform public._log_status(b.id, 'confirmed', 'completed', 'Ditandai selesai');
  return public._booking_result(b.id);
end $$;

-- Cron harian: tandai selesai booking yang sudah lewat. Meja/tiket tanpa check-in → komisi batal (no-show).
create or replace function public.auto_complete_bookings()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with done as (
    update public.bookings set status = 'completed', completed_at = now()
    where status = 'confirmed' and pillar in ('table_reservation', 'event_ticket') and ends_at < now() - interval '6 hours'
    returning id)
  select count(*) into n from done;
  update public.commissions c set status = 'void'
  from public.bookings b where b.id = c.booking_id and b.status = 'completed' and c.status = 'pending'
    and b.pillar in ('table_reservation', 'event_ticket');
  return n;
end $$;

-- ---------- Ketersediaan publik (tanpa data pribadi) ----------
create or replace function public.get_table_availability(p_session_id uuid)
returns table (table_id uuid, code text, status text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.code,
    case
      when s.status <> 'open' or not t.is_active or s.ends_at <= now()
           or exists (select 1 from public.club_table_blocks k where k.table_id = t.id and k.session_id = s.id) then 'unavailable'
      when exists (select 1 from public.inventory_holds h where h.kind = 'table' and h.table_id = t.id and h.session_id = s.id
                   and h.state = 'converted') then 'reserved'
      when exists (select 1 from public.inventory_holds h where h.kind = 'table' and h.table_id = t.id and h.session_id = s.id
                   and h.state = 'active' and h.expires_at > now()) then 'held'
      else 'available' end
  from public.club_sessions s join public.club_tables t on t.club_id = s.club_id
  join public.clubs c on c.id = s.club_id
  where s.id = p_session_id and (c.status = 'published' or public.is_partner_member(c.partner_id) or public.is_staff())
  order by t.code
$$;

create or replace function public.get_seat_availability(p_event_id uuid)
returns table (seat_id uuid, status text)
language sql stable security definer set search_path = '' as $$
  select s.id,
    case
      when s.is_blocked then 'unavailable'
      when exists (select 1 from public.inventory_holds h where h.kind = 'seat' and h.seat_id = s.id and h.state = 'converted') then 'reserved'
      when exists (select 1 from public.inventory_holds h where h.kind = 'seat' and h.seat_id = s.id and h.state = 'active' and h.expires_at > now()) then 'held'
      else 'available' end
  from public.seats s join public.events e on e.id = s.event_id
  where s.event_id = p_event_id and (e.status = 'published' or public.is_partner_member(e.partner_id) or public.is_staff())
$$;

create or replace function public.get_ticket_inventory(p_event_id uuid)
returns table (category_id uuid, name text, price bigint, is_seated boolean, remaining int, max_per_order int)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.price, c.is_seated,
    c.quantity_total - c.quantity_allocated
      + coalesce((select sum(h.quantity) from public.inventory_holds h
                  where h.category_id = c.id and h.state = 'active' and h.expires_at <= now()), 0)::int,
    c.max_per_order
  from public.ticket_categories c join public.events e on e.id = c.event_id
  where c.event_id = p_event_id and c.is_active and (e.status = 'published' or public.is_partner_member(e.partner_id) or public.is_staff())
  order by c.sort, c.price
$$;

-- Jadwal sibuk ruang venue (tanpa info siapa pemesannya)
create or replace function public.get_space_busy(p_space_id uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz, kind text)
language sql stable security definer set search_path = '' as $$
  select lower(h.period), upper(h.period), case when h.state = 'converted' then 'booked' else 'held' end
  from public.inventory_holds h
  where h.kind = 'space' and h.space_id = p_space_id and h.state in ('active', 'converted')
    and (h.state = 'converted' or h.expires_at > now()) and h.period && tstzrange(p_from, p_to)
    and p_to - p_from <= interval '400 days'
  union all
  select lower(b.period), upper(b.period), 'blocked' from public.venue_space_blocks b
  where b.space_id = p_space_id and b.period && tstzrange(p_from, p_to) and p_to - p_from <= interval '400 days'
  order by 1
$$;
