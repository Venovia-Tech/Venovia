-- M5: portal mitra — penyimpanan file (dokumen & foto), ringkasan, daftar pesanan, performa listing,
-- pembuatan sesi klub massal, dan pembuatan kursi bernomor sederhana.

-- ---------- Storage (hanya di Supabase; dilewati di PostgreSQL uji lokal) ----------
-- partner-docs  : PRIVAT. Path wajib "<partner_id>/<nama-file>". Hanya manajer mitra & staf yang bisa membaca.
-- listing-media : PUBLIK baca. Tulis hanya manajer mitra pada folder "<partner_id>/...". Maks 8 MB, hanya gambar.
do $storage$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Skema storage tidak ada (uji lokal) — kebijakan storage dilewati';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('partner-docs', 'partner-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('listing-media', 'listing-media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute $p$drop policy if exists venovia_docs_read on storage.objects$p$;
  execute $p$create policy venovia_docs_read on storage.objects for select to authenticated using (
    bucket_id = 'partner-docs' and (
      public.is_partner_member(((storage.foldername(name))[1])::uuid, 'manager')
      or public.is_staff(array['admin', 'moderator']::public.staff_role[])))$p$;
  execute $p$drop policy if exists venovia_docs_insert on storage.objects$p$;
  execute $p$create policy venovia_docs_insert on storage.objects for insert to authenticated with check (
    bucket_id = 'partner-docs' and public.is_partner_member(((storage.foldername(name))[1])::uuid, 'manager'))$p$;
  execute $p$drop policy if exists venovia_media_write on storage.objects$p$;
  execute $p$create policy venovia_media_write on storage.objects for insert to authenticated with check (
    bucket_id = 'listing-media' and public.can_manage_partner(((storage.foldername(name))[1])::uuid))$p$;
  execute $p$drop policy if exists venovia_media_update on storage.objects$p$;
  execute $p$create policy venovia_media_update on storage.objects for update to authenticated using (
    bucket_id = 'listing-media' and public.can_manage_partner(((storage.foldername(name))[1])::uuid))$p$;
  execute $p$drop policy if exists venovia_media_delete on storage.objects$p$;
  execute $p$create policy venovia_media_delete on storage.objects for delete to authenticated using (
    bucket_id = 'listing-media' and public.can_manage_partner(((storage.foldername(name))[1])::uuid))$p$;
end $storage$;

-- ---------- Mitra milik saya ----------
create or replace function public.my_partners()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'display_name', p.display_name, 'type', p.type, 'status', p.status,
    'status_note', p.status_note, 'slug', p.slug, 'role', m.role) order by p.created_at), '[]'::jsonb)
  from public.partner_members m join public.partners p on p.id = m.partner_id
  where m.user_id = auth.uid()
$$;

-- ---------- Ringkasan dashboard (angka dari transaksi nyata) ----------
create or replace function public.partner_dashboard(p_partner_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
begin
  if not (public.is_partner_member(p_partner_id) or public.is_staff()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'upcoming', (select count(*) from public.bookings where partner_id = p_partner_id and status = 'confirmed' and starts_at > now()),
    'pending_requests', (select count(*) from public.bookings where partner_id = p_partner_id and status = 'pending'),
    'awaiting_payment', (select count(*) from public.bookings where partner_id = p_partner_id and status in ('held', 'awaiting_payment') and hold_expires_at > now()),
    'month_gross', (select coalesce(sum(amount_paid - amount_refunded), 0) from public.bookings where partner_id = p_partner_id and confirmed_at >= v_month),
    'month_bookings', (select count(*) from public.bookings where partner_id = p_partner_id and confirmed_at >= v_month),
    'month_commission', (select coalesce(sum(amount), 0) from public.commissions where partner_id = p_partner_id and status <> 'void' and created_at >= v_month),
    'month_tickets', (select count(*) from public.tickets t join public.bookings b on b.id = t.booking_id
                      where b.partner_id = p_partner_id and t.kind = 'event_ticket' and t.issued_at >= v_month),
    'checkins_today', (select count(*) from public.checkins where partner_id = p_partner_id and result = 'ok'
                       and created_at >= (date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta')),
    'unsettled_net', (select coalesce(sum(b.amount_paid - b.amount_refunded - coalesce(c.amount, 0)), 0)
                      from public.bookings b left join public.commissions c on c.booking_id = b.id
                      where b.partner_id = p_partner_id and b.status in ('confirmed', 'completed')
                        and not exists (select 1 from public.payout_items i where i.booking_id = b.id)),
    'listings', jsonb_build_object(
      'venues', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.venues where partner_id = p_partner_id group by 1) x),
      'clubs', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.clubs where partner_id = p_partner_id group by 1) x),
      'events', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.events where partner_id = p_partner_id group by 1) x)));
end $$;

-- ---------- Daftar pesanan mitra (kontak tamu hanya untuk pesanan miliknya) ----------
create or replace function public.partner_bookings(p_partner_id uuid, p_status text default null, p_pillar public.pillar default null,
  p_q text default null, p_limit int default 30, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_partner_member(p_partner_id) or public.is_staff()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.bookings b where b.partner_id = p_partner_id
              and (p_status is null or b.status::text = p_status) and (p_pillar is null or b.pillar = p_pillar)
              and (p_q is null or b.reference ilike '%' || public._q_like(p_q) || '%' or b.contact_name ilike '%' || public._q_like(p_q) || '%')),
    'items', coalesce((select jsonb_agg(x) from (
      select b.id, b.reference, b.pillar, b.status, b.starts_at, b.ends_at, b.guest_count, b.contact_name, b.contact_phone, b.notes,
        b.subtotal, b.min_spend, b.amount_due_now, b.amount_paid, b.amount_refunded, b.hold_expires_at, b.created_at,
        coalesce(v.name, c.name, e.title) listing,
        (select string_agg(i.description, ', ') from public.booking_items i where i.booking_id = b.id) items,
        (select count(*) from public.tickets t where t.booking_id = b.id and t.status = 'used')::int checked_in,
        (select amount from public.commissions m where m.booking_id = b.id and m.status <> 'void') commission
      from public.bookings b
      left join public.venues v on v.id = b.venue_id left join public.clubs c on c.id = b.club_id left join public.events e on e.id = b.event_id
      where b.partner_id = p_partner_id
        and (p_status is null or b.status::text = p_status) and (p_pillar is null or b.pillar = p_pillar)
        and (p_q is null or b.reference ilike '%' || public._q_like(p_q) || '%' or b.contact_name ilike '%' || public._q_like(p_q) || '%')
      order by coalesce(b.starts_at, b.created_at) desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end $$;

-- ---------- Performa listing (periode) ----------
create or replace function public.partner_listing_performance(p_partner_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_partner_member(p_partner_id) or public.is_staff()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.gross desc) from (
    select coalesce(v.name, c.name, e.title) listing, b.pillar,
      count(*) filter (where b.status in ('confirmed', 'completed'))::int confirmed,
      count(*) filter (where b.status in ('cancelled', 'refunded'))::int cancelled,
      count(*) filter (where b.status = 'expired')::int expired,
      coalesce(sum(b.amount_paid - b.amount_refunded) filter (where b.status in ('confirmed', 'completed')), 0)::bigint gross,
      coalesce(sum(b.guest_count) filter (where b.status in ('confirmed', 'completed')), 0)::int guests
    from public.bookings b
    left join public.venues v on v.id = b.venue_id left join public.clubs c on c.id = b.club_id left join public.events e on e.id = b.event_id
    where b.partner_id = p_partner_id and b.created_at between p_from and p_to
    group by 1, 2) x), '[]'::jsonb);
end $$;

-- ---------- Klub: buat sesi malam secara massal ----------
create or replace function public.partner_create_sessions(p_club_id uuid, p_from date, p_to date, p_weekdays int[],
  p_start time, p_hours int, p_multiplier numeric default 1)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.clubs; n int;
begin
  select * into c from public.clubs where id = p_club_id;
  if not found or not public.can_manage_partner(c.partner_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 120 then raise exception 'PERIOD_INVALID' using errcode = 'P0001', hint = 'Maks. 120 hari sekali buat'; end if;
  if p_hours not between 1 and 14 then raise exception 'HOURS_INVALID' using errcode = 'P0001'; end if;
  insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at, min_spend_multiplier)
  select c.id, d::date, 'Malam', (d::date + p_start) at time zone 'Asia/Jakarta', (d::date + p_start) at time zone 'Asia/Jakarta' + make_interval(hours => p_hours), p_multiplier
  from generate_series(p_from, p_to, interval '1 day') d
  where extract(isodow from d)::int = any (coalesce(p_weekdays, array[1, 2, 3, 4, 5, 6, 7]))
    and d::date >= (now() at time zone 'Asia/Jakarta')::date
  on conflict (club_id, session_date, name) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Acara: buat kursi bernomor (blok persegi: seksi × baris × kursi) ----------
create or replace function public.partner_generate_seats(p_category_id uuid, p_section text, p_rows int, p_seats_per_row int)
returns int language plpgsql security definer set search_path = '' as $$
declare tc public.ticket_categories; e public.events; n int;
begin
  select * into tc from public.ticket_categories where id = p_category_id;
  select * into e from public.events where id = tc.event_id;
  if not found or not public.can_manage_partner(e.partner_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not tc.is_seated then raise exception 'CATEGORY_NOT_SEATED' using errcode = 'P0001'; end if;
  if p_section !~ '^[A-Za-z0-9]{1,6}$' or p_rows not between 1 and 26 or p_seats_per_row not between 1 and 80 then
    raise exception 'LAYOUT_INVALID' using errcode = 'P0001', hint = 'Seksi 1–6 huruf/angka, 1–26 baris, 1–80 kursi per baris';
  end if;
  if exists (select 1 from public.bookings where event_id = e.id and status not in ('cancelled', 'expired', 'refunded')) then
    raise exception 'EVENT_HAS_BOOKINGS' using errcode = 'P0001', hint = 'Peta kursi tidak bisa diubah setelah ada pesanan';
  end if;
  perform set_config('venovia.trusted', 'on', true);
  insert into public.seats (event_id, category_id, section, row_label, seat_number, x, y)
  select e.id, tc.id, upper(p_section), chr(64 + r), s, s, r
  from generate_series(1, p_rows) r, generate_series(1, p_seats_per_row) s
  on conflict (event_id, section, row_label, seat_number) do nothing;
  get diagnostics n = row_count;
  update public.ticket_categories set quantity_total = (select count(*) from public.seats where category_id = tc.id) where id = tc.id;
  return n;
end $$;

-- ---------- Hak akses ----------
revoke execute on function public.my_partners(), public.partner_dashboard(uuid),
  public.partner_bookings(uuid, text, public.pillar, text, int, int), public.partner_listing_performance(uuid, timestamptz, timestamptz),
  public.partner_create_sessions(uuid, date, date, int[], time, int, numeric), public.partner_generate_seats(uuid, text, int, int) from public, anon;
grant execute on function public.my_partners(), public.partner_dashboard(uuid),
  public.partner_bookings(uuid, text, public.pillar, text, int, int), public.partner_listing_performance(uuid, timestamptz, timestamptz),
  public.partner_create_sessions(uuid, date, date, int[], time, int, numeric), public.partner_generate_seats(uuid, text, int, int),
  public.register_partner(public.partner_type, text, text, text, text, text), public.submit_partner_verification(uuid) to authenticated, service_role;
