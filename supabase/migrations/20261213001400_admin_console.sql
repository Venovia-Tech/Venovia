-- M6: konsol admin. Semua fungsi memeriksa peran staf di server; frontend hanya menampilkan.
-- Peran: admin (semua), finance (uang), support (pelanggan & bantuan), moderator (mitra, listing, ulasan).

-- ---------- Siapa saya (peran staf) ----------
create or replace function public.my_staff_roles()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(role::text order by role), '{}') from public.staff_roles where user_id = auth.uid()
$$;

-- ---------- Ringkasan platform ----------
create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'customers', (select count(*) from public.profiles),
    'partners', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.partners group by 1) x),
    'listings_pending', (select (select count(*) from public.venues where status = 'pending_review') + (select count(*) from public.clubs where status = 'pending_review')
                                + (select count(*) from public.events where status = 'pending_review')),
    'listings_published', (select (select count(*) from public.venues where status = 'published' and not is_demo) + (select count(*) from public.clubs where status = 'published' and not is_demo)
                                + (select count(*) from public.events where status = 'published' and not is_demo)),
    'month_bookings', (select count(*) from public.bookings where confirmed_at >= v_month),
    'month_gmv', (select coalesce(sum(amount_paid - amount_refunded), 0) from public.bookings where confirmed_at >= v_month),
    'month_commission_earned', (select coalesce(sum(amount), 0) from public.commissions where status = 'earned' and created_at >= v_month),
    'month_commission_pending', (select coalesce(sum(amount), 0) from public.commissions where status = 'pending' and created_at >= v_month),
    'pending_venue_requests', (select count(*) from public.bookings where status = 'pending'),
    'refunds_open', (select count(*) from public.refunds where status in ('requested', 'approved', 'processing')),
    'payouts_open', (select count(*) from public.payouts where status in ('draft', 'approved', 'processing')),
    'support_open', (select count(*) from public.support_requests where status in ('open', 'in_progress')),
    'payment_events_unprocessed', (select count(*) from public.payment_events where processed_at is null and received_at < now() - interval '10 minutes'),
    'reviews_flagged', (select count(*) from public.reviews where status = 'flagged'));
end $$;

-- ---------- Mitra ----------
create or replace function public.admin_partners(p_status public.partner_status default null, p_q text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'moderator', 'finance', 'support']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.partners p where (p_status is null or p.status = p_status)
              and (p_q is null or p.display_name ilike '%' || public._q_like(p_q) || '%' or p.legal_name ilike '%' || public._q_like(p_q) || '%')),
    'items', coalesce((select jsonb_agg(x) from (
      select p.id, p.display_name, p.legal_name, p.type, p.status, p.status_note, p.email, p.phone, p.city_id, p.tax_id,
        p.bank_name, p.bank_account_name, p.bank_account_last4, p.submitted_at, p.verified_at, p.created_at,
        (select count(*) from public.partner_documents d where d.partner_id = p.id)::int docs,
        (select count(*) from public.partner_documents d where d.partner_id = p.id and d.status = 'pending')::int docs_pending,
        (select count(*) from public.venues v where v.partner_id = p.id)::int + (select count(*) from public.clubs c where c.partner_id = p.id)::int
          + (select count(*) from public.events e where e.partner_id = p.id)::int listings,
        (select count(*) from public.bookings b where b.partner_id = p.id and b.status in ('confirmed', 'completed'))::int bookings
      from public.partners p
      where (p_status is null or p.status = p_status)
        and (p_q is null or p.display_name ilike '%' || public._q_like(p_q) || '%' or p.legal_name ilike '%' || public._q_like(p_q) || '%')
      order by case p.status when 'submitted' then 0 else 1 end, coalesce(p.submitted_at, p.created_at) desc
      limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end $$;

create or replace function public.admin_suspend_partner(p_partner_id uuid, p_suspend boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if char_length(coalesce(p_note, '')) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  update public.partners set status = case when p_suspend then 'suspended' else 'verified' end::public.partner_status, status_note = p_note
  where id = p_partner_id and status in (case when p_suspend then 'verified' else 'suspended' end::public.partner_status);
  if not found then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  -- mitra ditangguhkan: listing tayang disembunyikan (diarsipkan tidak; cukup kembali ke tinjauan)
  if p_suspend then
    update public.venues set status = 'pending_review', moderation_note = 'Mitra ditangguhkan: ' || p_note where partner_id = p_partner_id and status = 'published';
    update public.clubs set status = 'pending_review', moderation_note = 'Mitra ditangguhkan: ' || p_note where partner_id = p_partner_id and status = 'published';
    update public.events set status = 'pending_review', moderation_note = 'Mitra ditangguhkan: ' || p_note where partner_id = p_partner_id and status = 'published';
  end if;
  perform public.audit(case when p_suspend then 'suspend_partner' else 'unsuspend_partner' end, 'partners', p_partner_id::text, jsonb_build_object('note', p_note));
end $$;

-- ---------- Listing (semua pilar) ----------
create or replace function public.admin_listings(p_status public.listing_status default null, p_kind text default null, p_q text default null,
  p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select * from (
      select 'venue' kind, v.id, v.slug, v.name, v.status, v.moderation_note, v.is_demo, v.is_featured, v.city_id, v.updated_at, v.cover_url,
        p.id partner_id, p.display_name partner, p.status partner_status from public.venues v join public.partners p on p.id = v.partner_id
      union all
      select 'club', c.id, c.slug, c.name, c.status, c.moderation_note, c.is_demo, c.is_featured, c.city_id, c.updated_at, c.cover_url,
        p.id, p.display_name, p.status from public.clubs c join public.partners p on p.id = c.partner_id
      union all
      select 'event', e.id, e.slug, e.title, e.status, e.moderation_note, e.is_demo, e.is_featured, e.city_id, e.updated_at, e.cover_url,
        p.id, p.display_name, p.status from public.events e join public.partners p on p.id = e.partner_id
    ) l
    where (p_status is null or l.status = p_status) and (p_kind is null or l.kind = p_kind)
      and (p_q is null or l.name ilike '%' || public._q_like(p_q) || '%' or l.partner ilike '%' || public._q_like(p_q) || '%')
    order by case l.status when 'pending_review' then 0 else 1 end, l.updated_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

-- Ganti: menayangkan butuh mitra terverifikasi + catat audit + kabari pemilik
create or replace function public.admin_set_listing_status(p_kind text, p_id uuid, p_status public.listing_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_partner uuid; v_name text;
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_kind = 'venue' then select partner_id, name into v_partner, v_name from public.venues where id = p_id;
  elsif p_kind = 'club' then select partner_id, name into v_partner, v_name from public.clubs where id = p_id;
  elsif p_kind = 'event' then select partner_id, title into v_partner, v_name from public.events where id = p_id;
  else raise exception 'KIND_INVALID' using errcode = 'P0001'; end if;
  if v_partner is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_status = 'published' and not exists (select 1 from public.partners where id = v_partner and status = 'verified') then
    raise exception 'PARTNER_NOT_VERIFIED' using errcode = 'P0001';
  end if;
  if p_status = 'rejected' and char_length(coalesce(p_note, '')) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if p_kind = 'venue' then update public.venues set status = p_status, moderation_note = p_note where id = p_id;
  elsif p_kind = 'club' then update public.clubs set status = p_status, moderation_note = p_note where id = p_id;
  else update public.events set status = p_status, moderation_note = p_note where id = p_id; end if;
  perform public.audit('listing_status', p_kind, p_id::text, jsonb_build_object('status', p_status, 'note', p_note));
  if p_status in ('published', 'rejected') then
    insert into public.notifications (user_id, type, title, body, link, email_status)
    select m.user_id, 'listing_' || p_status::text,
      case when p_status = 'published' then 'Listing tayang: ' else 'Listing perlu perbaikan: ' end || v_name, coalesce(p_note, ''), 'mitra/dashboard.html#listing', 'queued'
    from public.partner_members m where m.partner_id = v_partner and m.role in ('owner', 'manager');
  end if;
end $$;

create or replace function public.admin_feature_listing(p_kind text, p_id uuid, p_featured boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_kind = 'venue' then update public.venues set is_featured = p_featured where id = p_id and status = 'published';
  elsif p_kind = 'club' then update public.clubs set is_featured = p_featured where id = p_id and status = 'published';
  elsif p_kind = 'event' then update public.events set is_featured = p_featured where id = p_id and status = 'published';
  else raise exception 'KIND_INVALID' using errcode = 'P0001'; end if;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.audit('feature_listing', p_kind, p_id::text, jsonb_build_object('featured', p_featured));
end $$;

-- ---------- Pesanan (semua mitra) ----------
create or replace function public.admin_bookings(p_status text default null, p_pillar public.pillar default null, p_q text default null,
  p_from timestamptz default null, p_to timestamptz default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.bookings b where (p_status is null or b.status::text = p_status) and (p_pillar is null or b.pillar = p_pillar)
      and (p_from is null or b.created_at >= p_from) and (p_to is null or b.created_at <= p_to)
      and (p_q is null or b.reference ilike '%' || public._q_like(p_q) || '%' or b.contact_name ilike '%' || public._q_like(p_q) || '%')),
    'items', coalesce((select jsonb_agg(x) from (
      select b.id, b.reference, b.pillar, b.status, b.starts_at, b.created_at, b.guest_count, b.contact_name, b.contact_phone,
        b.subtotal, b.amount_due_now, b.amount_paid, b.amount_refunded, p.display_name partner, coalesce(v.name, c.name, e.title) listing,
        (select y.status from public.payments y where y.booking_id = b.id order by y.created_at desc limit 1) payment_status,
        (select y.provider from public.payments y where y.booking_id = b.id order by y.created_at desc limit 1) payment_provider,
        (select m.amount from public.commissions m where m.booking_id = b.id and m.status <> 'void') commission,
        (select m.status from public.commissions m where m.booking_id = b.id order by m.created_at desc limit 1) commission_status
      from public.bookings b join public.partners p on p.id = b.partner_id
      left join public.venues v on v.id = b.venue_id left join public.clubs c on c.id = b.club_id left join public.events e on e.id = b.event_id
      where (p_status is null or b.status::text = p_status) and (p_pillar is null or b.pillar = p_pillar)
        and (p_from is null or b.created_at >= p_from) and (p_to is null or b.created_at <= p_to)
        and (p_q is null or b.reference ilike '%' || public._q_like(p_q) || '%' or b.contact_name ilike '%' || public._q_like(p_q) || '%')
      order by b.created_at desc
      limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end $$;

-- ---------- Pelanggan ----------
create or replace function public.admin_customers(p_q text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'support']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select u.id, u.email, u.email_confirmed_at is not null verified, u.created_at, u.last_sign_in_at, pr.full_name, pr.phone, pr.city_id,
      (select count(*) from public.bookings b where b.customer_id = u.id)::int bookings,
      (select coalesce(sum(b.amount_paid - b.amount_refunded), 0) from public.bookings b where b.customer_id = u.id)::bigint spent,
      (select array_agg(s.role::text) from public.staff_roles s where s.user_id = u.id) staff_roles
    from auth.users u left join public.profiles pr on pr.id = u.id
    where p_q is null or u.email ilike '%' || public._q_like(p_q) || '%' or pr.full_name ilike '%' || public._q_like(p_q) || '%' or pr.phone ilike '%' || public._q_like(p_q) || '%'
    order by u.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

-- ---------- Aturan komisi: tarif khusus mitra hanya terlihat mitra itu & staf ----------
drop policy if exists commission_rules_read on public.commission_rules;
create policy commission_rules_read on public.commission_rules for select using (
  partner_id is null and auth.uid() is not null or public.is_partner_member(partner_id, 'manager') or public.is_staff());

create or replace function public.admin_commission_rules()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_staff(array['admin', 'finance']::public.staff_role[]) then null else
    coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pillar', r.pillar, 'partner_id', r.partner_id, 'partner', p.display_name,
      'basis', r.basis, 'rate_bps', r.rate_bps, 'cap_amount', r.cap_amount, 'active_from', r.active_from, 'active_until', r.active_until,
      'note', r.note, 'created_at', r.created_at, 'current', r.active_from <= now() and (r.active_until is null or r.active_until > now()))
      order by r.pillar, r.partner_id nulls first, r.active_from desc)
    from public.commission_rules r left join public.partners p on p.id = r.partner_id), '[]'::jsonb) end
$$;

-- ---------- Bantuan ----------
create or replace function public.admin_support_requests(p_status text default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select r.id, r.category, r.subject, r.status, r.created_at, r.updated_at, u.email, bk.reference,
      (select jsonb_agg(jsonb_build_object('is_staff', m.is_staff, 'body', m.body, 'created_at', m.created_at) order by m.id)
       from public.support_messages m where m.request_id = r.id) messages
    from public.support_requests r join auth.users u on u.id = r.user_id left join public.bookings bk on bk.id = r.booking_id
    where p_status is null or r.status = p_status
    order by case r.status when 'open' then 0 when 'in_progress' then 1 else 2 end, r.updated_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;

-- ---------- Ulasan ----------
create or replace function public.admin_reviews(p_status text default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select r.id, r.rating, r.title, r.body, r.status, r.partner_reply, r.created_at, coalesce(v.name, c.name, e.title) listing, pr.full_name author
    from public.reviews r left join public.venues v on v.id = r.venue_id left join public.clubs c on c.id = r.club_id
    left join public.events e on e.id = r.event_id left join public.profiles pr on pr.id = r.customer_id
    where p_status is null or r.status = p_status
    order by case r.status when 'flagged' then 0 else 1 end, r.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;

create or replace function public.admin_moderate_review(p_review_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'moderator']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status not in ('published', 'hidden', 'flagged') then raise exception 'STATUS_INVALID' using errcode = 'P0001'; end if;
  update public.reviews set status = p_status, moderated_by = auth.uid() where id = p_review_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.audit('moderate_review', 'reviews', p_review_id::text, jsonb_build_object('status', p_status, 'note', p_note));
end $$;

-- ---------- Konten beranda (audit) ----------
create or replace function public.audit_site_content()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.audit(lower(tg_op), 'site_content', coalesce(new.key, old.key), case when tg_op = 'DELETE' then null else new.value end);
  return coalesce(new, old);
end $$;
drop trigger if exists site_content_audit on public.site_content;
create trigger site_content_audit after insert or update or delete on public.site_content for each row execute function public.audit_site_content();

-- ---------- Hak akses ----------
revoke execute on function public.my_staff_roles(), public.admin_overview(), public.admin_partners(public.partner_status, text, int, int),
  public.admin_suspend_partner(uuid, boolean, text), public.admin_listings(public.listing_status, text, text, int, int),
  public.admin_set_listing_status(text, uuid, public.listing_status, text), public.admin_feature_listing(text, uuid, boolean),
  public.admin_bookings(text, public.pillar, text, timestamptz, timestamptz, int, int), public.admin_customers(text, int, int),
  public.admin_commission_rules(), public.admin_support_requests(text, int), public.admin_reviews(text, int),
  public.admin_moderate_review(uuid, text, text), public.audit_site_content() from public, anon;
grant execute on function public.my_staff_roles(), public.admin_overview(), public.admin_partners(public.partner_status, text, int, int),
  public.admin_suspend_partner(uuid, boolean, text), public.admin_listings(public.listing_status, text, text, int, int),
  public.admin_set_listing_status(text, uuid, public.listing_status, text), public.admin_feature_listing(text, uuid, boolean),
  public.admin_bookings(text, public.pillar, text, timestamptz, timestamptz, int, int), public.admin_customers(text, int, int),
  public.admin_commission_rules(), public.admin_support_requests(text, int), public.admin_reviews(text, int),
  public.admin_moderate_review(uuid, text, text) to authenticated, service_role;
