-- VENOVIA — Migrasi 6: Row Level Security, hak akses fungsi, alur mitra & admin
-- Aturan dasar: pelanggan hanya melihat datanya sendiri; mitra hanya data bisnisnya; staf sesuai peran.
-- Tabel transaksi (booking, hold, pembayaran, tiket) TIDAK bisa ditulis langsung dari browser — hanya lewat fungsi.

-- ---------- Aktifkan RLS di semua tabel ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Helper visibilitas listing (dipakai banyak kebijakan)
create or replace function public.can_view_listing(p_partner uuid, p_status public.listing_status)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_status = 'published' or public.is_partner_member(p_partner) or public.is_staff()
$$;
create or replace function public.can_manage_partner(p_partner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_partner_member(p_partner, 'manager') or public.is_staff(array['admin', 'moderator']::public.staff_role[])
$$;
create or replace function public.can_view_booking(p_booking uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b where b.id = p_booking
    and (b.customer_id = auth.uid() or public.is_partner_member(b.partner_id) or public.is_staff()))
$$;

-- ---------- Referensi & konten ----------
create policy cities_read on public.cities for select using (true);
create policy cities_admin on public.cities for all using (public.is_admin()) with check (public.is_admin());
create policy site_content_read on public.site_content for select using (true);
create policy site_content_admin on public.site_content for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Akun ----------
create policy profiles_own on public.profiles for select using (id = auth.uid() or public.is_staff());
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy staff_roles_read on public.staff_roles for select using (user_id = auth.uid() or public.is_admin());
create policy staff_roles_admin on public.staff_roles for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Mitra ----------
create policy partners_read on public.partners for select using (public.is_partner_member(id) or public.is_staff());
create policy partners_update on public.partners for update using (public.can_manage_partner(id)) with check (public.can_manage_partner(id));
create policy partner_members_read on public.partner_members for select using (public.is_partner_member(partner_id) or public.is_staff());
create policy partner_members_owner on public.partner_members for all
  using (public.is_partner_member(partner_id, 'owner') or public.is_admin())
  with check (public.is_partner_member(partner_id, 'owner') or public.is_admin());
create policy partner_docs_read on public.partner_documents for select using (public.is_partner_member(partner_id, 'manager') or public.is_staff(array['admin', 'moderator']::public.staff_role[]));
create policy partner_docs_insert on public.partner_documents for insert
  with check (public.is_partner_member(partner_id, 'manager') and uploaded_by = auth.uid() and status = 'pending' and reviewed_by is null);
create policy partner_docs_review on public.partner_documents for update
  using (public.is_staff(array['admin', 'moderator']::public.staff_role[])) with check (public.is_staff(array['admin', 'moderator']::public.staff_role[]));

-- Profil publik mitra (hanya kolom aman, hanya yang terverifikasi)
create or replace function public.public_partners()
returns table (id uuid, type public.partner_type, display_name text, slug text, city_id text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.type, p.display_name, p.slug, p.city_id from public.partners p where p.status = 'verified'
$$;

-- ---------- Listing ----------
create policy floor_plans_read on public.floor_plans for select using (
  is_demo or public.is_partner_member(partner_id) or public.is_staff()
  or exists (select 1 from public.clubs c where c.floor_plan_id = floor_plans.id and c.status = 'published')
  or exists (select 1 from public.events e where e.floor_plan_id = floor_plans.id and e.status = 'published')
  or exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id
             where s.floor_plan_id = floor_plans.id and v.status = 'published'));
create policy floor_plans_write on public.floor_plans for all using (public.can_manage_partner(partner_id)) with check (public.can_manage_partner(partner_id));

create policy venues_read on public.venues for select using (public.can_view_listing(partner_id, status));
create policy venues_insert on public.venues for insert with check (public.can_manage_partner(partner_id));
create policy venues_update on public.venues for update using (public.can_manage_partner(partner_id)) with check (public.can_manage_partner(partner_id));
create policy venues_delete on public.venues for delete using (status = 'draft' and public.can_manage_partner(partner_id));

create policy clubs_read on public.clubs for select using (public.can_view_listing(partner_id, status));
create policy clubs_insert on public.clubs for insert with check (public.can_manage_partner(partner_id));
create policy clubs_update on public.clubs for update using (public.can_manage_partner(partner_id)) with check (public.can_manage_partner(partner_id));
create policy clubs_delete on public.clubs for delete using (status = 'draft' and public.can_manage_partner(partner_id));

create policy events_read on public.events for select using (public.can_view_listing(partner_id, status));
create policy events_insert on public.events for insert with check (public.can_manage_partner(partner_id));
create policy events_update on public.events for update using (public.can_manage_partner(partner_id)) with check (public.can_manage_partner(partner_id));
create policy events_delete on public.events for delete using (status = 'draft' and public.can_manage_partner(partner_id));

-- Anak listing: ikut induknya
create policy venue_spaces_read on public.venue_spaces for select using (exists (select 1 from public.venues v where v.id = venue_id and public.can_view_listing(v.partner_id, v.status)));
create policy venue_spaces_write on public.venue_spaces for all
  using (exists (select 1 from public.venues v where v.id = venue_id and public.can_manage_partner(v.partner_id)))
  with check (exists (select 1 from public.venues v where v.id = venue_id and public.can_manage_partner(v.partner_id)));

create policy venue_packages_read on public.venue_packages for select using (exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = space_id and public.can_view_listing(v.partner_id, v.status)));
create policy venue_packages_write on public.venue_packages for all
  using (exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = space_id and public.can_manage_partner(v.partner_id)))
  with check (exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = space_id and public.can_manage_partner(v.partner_id)));

create policy venue_blocks_partner on public.venue_space_blocks for all
  using (exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = space_id and public.can_manage_partner(v.partner_id)))
  with check (exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = space_id and public.can_manage_partner(v.partner_id)));

create policy club_tables_read on public.club_tables for select using (exists (select 1 from public.clubs c where c.id = club_id and public.can_view_listing(c.partner_id, c.status)));
create policy club_tables_write on public.club_tables for all
  using (exists (select 1 from public.clubs c where c.id = club_id and public.can_manage_partner(c.partner_id)))
  with check (exists (select 1 from public.clubs c where c.id = club_id and public.can_manage_partner(c.partner_id)));

create policy club_sessions_read on public.club_sessions for select using (exists (select 1 from public.clubs c where c.id = club_id and public.can_view_listing(c.partner_id, c.status)));
create policy club_sessions_write on public.club_sessions for all
  using (exists (select 1 from public.clubs c where c.id = club_id and public.can_manage_partner(c.partner_id)))
  with check (exists (select 1 from public.clubs c where c.id = club_id and public.can_manage_partner(c.partner_id)));

create policy club_table_blocks_partner on public.club_table_blocks for all
  using (exists (select 1 from public.club_tables t join public.clubs c on c.id = t.club_id where t.id = table_id and public.can_manage_partner(c.partner_id)))
  with check (exists (select 1 from public.club_tables t join public.clubs c on c.id = t.club_id where t.id = table_id and public.can_manage_partner(c.partner_id)));

create policy ticket_categories_read on public.ticket_categories for select using (exists (select 1 from public.events e where e.id = event_id and public.can_view_listing(e.partner_id, e.status)));
create policy ticket_categories_write on public.ticket_categories for all
  using (exists (select 1 from public.events e where e.id = event_id and public.can_manage_partner(e.partner_id)))
  with check (exists (select 1 from public.events e where e.id = event_id and public.can_manage_partner(e.partner_id)));

create policy seats_read on public.seats for select using (exists (select 1 from public.events e where e.id = event_id and public.can_view_listing(e.partner_id, e.status)));
create policy seats_write on public.seats for all
  using (exists (select 1 from public.events e where e.id = event_id and public.can_manage_partner(e.partner_id)))
  with check (exists (select 1 from public.events e where e.id = event_id and public.can_manage_partner(e.partner_id)));

create policy pov_assets_read on public.pov_assets for select using (
  public.is_partner_member(partner_id) or public.is_staff()
  or exists (select 1 from public.clubs c where c.id = club_id and c.status = 'published')
  or exists (select 1 from public.club_tables t join public.clubs c on c.id = t.club_id where t.id = club_table_id and c.status = 'published')
  or exists (select 1 from public.events e where e.id = event_id and e.status = 'published')
  or exists (select 1 from public.venue_spaces s join public.venues v on v.id = s.venue_id where s.id = venue_space_id and v.status = 'published'));
create policy pov_assets_write on public.pov_assets for all using (public.can_manage_partner(partner_id)) with check (public.can_manage_partner(partner_id));

-- Mitra tidak boleh menandai aset POV sebagai "terverifikasi" sendiri
create or replace function public.guard_pov_asset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_verified and not public.is_staff(array['admin', 'moderator']::public.staff_role[]) and auth.role() <> 'service_role'
     and (tg_op = 'INSERT' or not old.is_verified) then
    raise exception 'Verifikasi aset POV dilakukan tim VENOVIA' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger pov_assets_guard before insert or update on public.pov_assets for each row execute function public.guard_pov_asset();

-- ---------- Transaksi (baca saja; tulis lewat fungsi) ----------
create policy bookings_read on public.bookings for select
  using (customer_id = auth.uid() or public.is_partner_member(partner_id) or public.is_staff());
create policy booking_items_read on public.booking_items for select using (public.can_view_booking(booking_id));
create policy booking_history_read on public.booking_status_history for select using (public.can_view_booking(booking_id));
create policy inventory_holds_staff on public.inventory_holds for select using (public.is_staff());
create policy payments_read on public.payments for select using (
  exists (select 1 from public.bookings b where b.id = booking_id and (b.customer_id = auth.uid() or public.is_partner_member(b.partner_id, 'manager')))
  or public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy payment_events_staff on public.payment_events for select using (public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy refunds_read on public.refunds for select using (
  exists (select 1 from public.bookings b where b.id = booking_id and (b.customer_id = auth.uid() or public.is_partner_member(b.partner_id, 'manager')))
  or public.is_staff(array['admin', 'finance', 'support']::public.staff_role[]));
create policy refunds_finance on public.refunds for update
  using (public.is_staff(array['admin', 'finance']::public.staff_role[])) with check (public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy commission_rules_read on public.commission_rules for select using (auth.uid() is not null);
create policy commission_rules_write on public.commission_rules for all
  using (public.is_staff(array['admin', 'finance']::public.staff_role[])) with check (public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy commissions_read on public.commissions for select using (public.is_partner_member(partner_id, 'manager') or public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy payouts_read on public.payouts for select using (public.is_partner_member(partner_id, 'manager') or public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy payouts_finance on public.payouts for all
  using (public.is_staff(array['admin', 'finance']::public.staff_role[])) with check (public.is_staff(array['admin', 'finance']::public.staff_role[]));
create policy payout_items_read on public.payout_items for select using (
  exists (select 1 from public.payouts p where p.id = payout_id and (public.is_partner_member(p.partner_id, 'manager') or public.is_staff(array['admin', 'finance']::public.staff_role[]))));
create policy tickets_read on public.tickets for select using (public.can_view_booking(booking_id));
create policy ticket_secrets_owner on public.ticket_secrets for select using (
  exists (select 1 from public.tickets t join public.bookings b on b.id = t.booking_id where t.id = ticket_id and b.customer_id = auth.uid()));
create policy checkins_read on public.checkins for select using (public.is_partner_member(partner_id) or public.is_staff());

-- ---------- Interaksi ----------
create policy reviews_read on public.reviews for select using (status = 'published' or customer_id = auth.uid() or public.is_staff()
  or exists (select 1 from public.bookings b where b.id = booking_id and public.is_partner_member(b.partner_id)));
create policy reviews_moderate on public.reviews for update using (public.is_staff(array['admin', 'moderator']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'moderator']::public.staff_role[]));
create policy favorites_own on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own on public.notifications for select using (user_id = auth.uid());
create policy support_read on public.support_requests for select using (user_id = auth.uid() or public.is_staff()
  or (partner_id is not null and public.is_partner_member(partner_id, 'manager')));
create policy support_insert on public.support_requests for insert with check (user_id = auth.uid() and status = 'open' and assigned_to is null
  and (booking_id is null or exists (select 1 from public.bookings b where b.id = booking_id and b.customer_id = auth.uid())));
create policy support_staff on public.support_requests for update using (public.is_staff()) with check (public.is_staff());
create policy support_messages_read on public.support_messages for select using (
  exists (select 1 from public.support_requests r where r.id = request_id and (r.user_id = auth.uid() or public.is_staff())));
create policy support_messages_insert on public.support_messages for insert with check (author_id = auth.uid() and (
  (not is_staff and exists (select 1 from public.support_requests r where r.id = request_id and r.user_id = auth.uid()))
  or (is_staff and public.is_staff())));
create policy audit_logs_admin on public.audit_logs for select using (public.is_admin());

-- Tandai notifikasi dibaca (satu-satunya perubahan yang boleh pengguna lakukan)
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns int language sql security definer set search_path = '' as $$
  with u as (update public.notifications set read_at = now()
             where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids)) returning 1)
  select count(*)::int from u
$$;

-- ---------- Alur mitra ----------
create or replace function public.register_partner(p_type public.partner_type, p_display_name text, p_slug text,
  p_email text default null, p_phone text default null, p_city_id text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_id uuid;
begin
  if (select count(*) from public.partners where created_by = v_user) >= 3 then
    raise exception 'PARTNER_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.partners (type, display_name, slug, email, phone, city_id, created_by)
  values (p_type, trim(p_display_name), lower(p_slug), p_email, p_phone, p_city_id, v_user) returning id into v_id;
  insert into public.partner_members (partner_id, user_id, role) values (v_id, v_user, 'owner');
  return v_id;
end $$;

create or replace function public.submit_partner_verification(p_partner_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.partners;
begin
  perform public._require_user();
  select * into p from public.partners where id = p_partner_id for update;
  if not found or not public.is_partner_member(p_partner_id, 'owner') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p.status not in ('draft', 'rejected') then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if p.legal_name is null or p.email is null or p.phone is null then
    raise exception 'PROFILE_INCOMPLETE' using errcode = 'P0001', hint = 'Lengkapi nama badan usaha, email, dan telepon';
  end if;
  if not exists (select 1 from public.partner_documents d where d.partner_id = p.id) then
    raise exception 'DOCUMENTS_REQUIRED' using errcode = 'P0001';
  end if;
  perform public._trusted();
  update public.partners set status = 'submitted', submitted_at = now(), status_note = null where id = p.id;
  insert into public.notifications (user_id, type, title, body, link)
  select s.user_id, 'admin_partner_submitted', 'Mitra baru menunggu verifikasi', p.display_name, 'admin/mitra.html?id=' || p.id
  from public.staff_roles s where s.role in ('admin', 'moderator');
end $$;

create or replace function public.admin_review_partner(p_partner_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.partners;
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into p from public.partners where id = p_partner_id for update;
  if not found or p.status not in ('submitted', 'verified', 'suspended') then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  update public.partners set status = case when p_approve then 'verified' else 'rejected' end::public.partner_status,
    status_note = p_note, verified_at = case when p_approve then now() end, verified_by = case when p_approve then auth.uid() end
  where id = p.id;
  insert into public.notifications (user_id, type, title, body, link, email_status)
  select m.user_id, case when p_approve then 'partner_verified' else 'partner_rejected' end,
    case when p_approve then 'Akun mitra terverifikasi' else 'Verifikasi mitra perlu perbaikan' end,
    coalesce(p_note, ''), 'mitra/', 'queued'
  from public.partner_members m where m.partner_id = p.id and m.role = 'owner';
end $$;

create or replace function public.admin_set_listing_status(p_kind text, p_id uuid, p_status public.listing_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_kind = 'venue' then update public.venues set status = p_status, moderation_note = p_note where id = p_id;
  elsif p_kind = 'club' then update public.clubs set status = p_status, moderation_note = p_note where id = p_id;
  elsif p_kind = 'event' then update public.events set status = p_status, moderation_note = p_note where id = p_id;
  else raise exception 'KIND_INVALID' using errcode = 'P0001'; end if;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end $$;

create or replace function public.admin_set_staff_role(p_user_id uuid, p_role public.staff_role, p_grant boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_grant then
    insert into public.staff_roles (user_id, role, granted_by) values (p_user_id, p_role, auth.uid()) on conflict do nothing;
  else
    if p_user_id = auth.uid() and p_role = 'admin' then raise exception 'CANNOT_REMOVE_OWN_ADMIN' using errcode = 'P0001'; end if;
    delete from public.staff_roles where user_id = p_user_id and role = p_role;
  end if;
  perform public.audit(case when p_grant then 'grant_role' else 'revoke_role' end, 'staff_roles', p_user_id::text, jsonb_build_object('role', p_role));
end $$;

-- Ulasan hanya dari pelanggan yang booking-nya selesai
create or replace function public.submit_review(p_booking_id uuid, p_rating int, p_title text default null, p_body text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); b public.bookings; v_id uuid;
begin
  select * into b from public.bookings where id = p_booking_id;
  if not found or b.customer_id <> v_user then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if b.status <> 'completed' then raise exception 'BOOKING_NOT_COMPLETED' using errcode = 'P0001'; end if;
  insert into public.reviews (booking_id, customer_id, venue_id, club_id, event_id, rating, title, body)
  values (b.id, v_user, b.venue_id, b.club_id, case when b.venue_id is null and b.club_id is null then b.event_id end, p_rating, p_title, p_body)
  returning id into v_id;
  return v_id;
end $$;

-- ---------- Hak eksekusi fungsi ----------
-- Supabase memberi EXECUTE ke anon/authenticated secara default → cabut semua, lalu buka satu per satu.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- dipakai kebijakan RLS & trigger (harus bisa dieksekusi semua peran)
grant execute on function public.is_staff(public.staff_role[]), public.is_admin(), public.is_partner_member(uuid, public.member_role),
  public.is_verified_partner_member(uuid, public.member_role), public.can_view_listing(uuid, public.listing_status),
  public.can_manage_partner(uuid), public.can_view_booking(uuid) to anon, authenticated;
-- publik (tanpa login)
grant execute on function public.quote_venue(uuid, timestamptz, timestamptz, uuid, int), public.get_table_availability(uuid),
  public.get_seat_availability(uuid), public.get_ticket_inventory(uuid), public.get_space_busy(uuid, timestamptz, timestamptz),
  public.public_partners() to anon, authenticated;
-- butuh login
grant execute on function public.hold_table(uuid, uuid, int, text, text, text, text),
  public.hold_tickets(uuid, jsonb, uuid[], text, text, text),
  public.request_venue_booking(uuid, timestamptz, timestamptz, int, text, uuid, text, text, text),
  public.partner_respond_venue_request(uuid, boolean, text, int),
  public.prepare_payment(uuid), public.cancel_booking(uuid, text), public.check_in(text, text), public.complete_booking(uuid),
  public.mark_notifications_read(uuid[]), public.register_partner(public.partner_type, text, text, text, text, text),
  public.submit_partner_verification(uuid), public.admin_review_partner(uuid, boolean, text),
  public.admin_set_listing_status(text, uuid, public.listing_status, text), public.admin_set_staff_role(uuid, public.staff_role, boolean),
  public.submit_review(uuid, int, text, text) to authenticated;
-- process_payment_event, attach_payment_provider_ref, expire_stale_bookings, auto_complete_bookings: service_role saja (Edge Function / cron)

-- Tabel transaksi: cabut hak tulis langsung dari klien (lapisan kedua selain RLS)
revoke insert, update, delete on public.bookings, public.booking_items, public.booking_status_history, public.inventory_holds,
  public.payments, public.payment_events, public.commissions, public.tickets, public.ticket_secrets, public.checkins,
  public.audit_logs, public.notifications, public.payout_items from anon, authenticated;
revoke all on public.payment_events, public.inventory_holds, public.audit_logs from anon;
revoke update, delete on public.reviews from anon;
revoke insert on public.reviews, public.partners from anon, authenticated;

-- Fungsi baru di masa depan tidak otomatis terbuka
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
