-- Label item deposit meja: angka min. belanja tidak berformat (Rp5200000). Min. belanja sudah tampil di baris sendiri,
-- jadi label cukup "Deposit meja C5". Data lama ikut dirapikan.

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
  values (v_id, 'table', t.id, 'Deposit meja ' || t.code, 1, v_dep, v_dep);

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


update public.booking_items set description = regexp_replace(description, ' \(min\. belanja Rp[0-9]+\)$', '')
  where item_type = 'table' and description ~ ' \(min\. belanja Rp[0-9]+\)$';
