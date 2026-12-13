-- M7: pengiriman notifikasi (email + WhatsApp opsional) lewat Edge Function notifications-dispatch.
-- Notifikasi di aplikasi sudah ada (tabel notifications). Migrasi ini menambah antrean kirim yang aman diulang.

alter table public.notifications drop constraint if exists notifications_email_status_check;
alter table public.notifications add constraint notifications_email_status_check
  check (email_status in ('queued', 'sending', 'sent', 'failed', 'skipped'));
alter table public.notifications
  add column if not exists email_attempts int not null default 0,
  add column if not exists email_error text,
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_claimed_at timestamptz,
  add column if not exists wa_status text check (wa_status in ('sent', 'failed', 'skipped'));
create index if not exists notifications_queue_idx on public.notifications (created_at) where email_status in ('queued', 'sending', 'failed');

alter table public.profiles add column if not exists whatsapp_opt_in boolean not null default false;

-- Tautan notifikasi mitra menuju dashboard (halaman lama mitra/booking.html tidak ada)
create or replace function public._notify_partner(p_partner uuid, p_type text, p_title text, p_body text, p_booking uuid)
returns void language sql set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link, booking_id, email_status)
  select m.user_id, p_type, p_title, p_body, 'mitra/dashboard.html#pesanan', p_booking, 'queued'
  from public.partner_members m where m.partner_id = p_partner and m.role in ('owner', 'manager')
$$;
update public.notifications set link = 'mitra/dashboard.html#pesanan' where link like 'mitra/booking.html%';

-- Ambil antrean (hanya service_role). Aman dijalankan paralel (skip locked); yang macet >15 menit diambil ulang;
-- gagal dicoba ulang maks 3 kali dengan jeda.
create or replace function public.claim_notifications(p_limit int default 25)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with c as (
    select n.id from public.notifications n
    where (n.email_status = 'queued')
       or (n.email_status = 'sending' and n.email_claimed_at < now() - interval '15 minutes')
       or (n.email_status = 'failed' and n.email_attempts < 3 and n.email_claimed_at < now() - interval '5 minutes' * n.email_attempts)
    order by n.created_at
    limit least(greatest(coalesce(p_limit, 25), 1), 100)
    for update skip locked
  ), u as (
    update public.notifications n set email_status = 'sending', email_claimed_at = now(), email_attempts = n.email_attempts + 1
    from c where n.id = c.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'type', u.type, 'title', u.title, 'body', u.body, 'link', u.link,
      'attempt', u.email_attempts, 'email', au.email, 'name', p.full_name, 'phone', p.phone, 'whatsapp_opt_in', coalesce(p.whatsapp_opt_in, false),
      'reference', b.reference, 'starts_at', b.starts_at) order by u.created_at), '[]'::jsonb)
  into v
  from u join auth.users au on au.id = u.user_id left join public.profiles p on p.id = u.user_id left join public.bookings b on b.id = u.booking_id;
  return v;
end $$;

create or replace function public.finish_notification(p_id uuid, p_email_status text, p_error text default null, p_wa_status text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_email_status not in ('sent', 'failed', 'skipped') then raise exception 'STATUS_INVALID' using errcode = 'P0001'; end if;
  update public.notifications set email_status = p_email_status, email_error = left(p_error, 500),
    email_sent_at = case when p_email_status = 'sent' then now() else email_sent_at end,
    wa_status = coalesce(p_wa_status, wa_status)
  where id = p_id and email_status = 'sending';
end $$;

-- Ringkasan antrean untuk admin
create or replace function public.admin_notification_stats()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'by_status', (select jsonb_object_agg(coalesce(email_status, 'none'), n) from (select email_status, count(*) n from public.notifications where created_at > now() - interval '7 days' group by 1) x),
    'recent_failures', coalesce((select jsonb_agg(jsonb_build_object('type', type, 'error', email_error, 'attempts', email_attempts, 'at', email_claimed_at) order by email_claimed_at desc)
       from (select * from public.notifications where email_status = 'failed' order by email_claimed_at desc limit 20) f), '[]'::jsonb)) end
$$;

revoke execute on function public.claim_notifications(int), public.finish_notification(uuid, text, text, text), public.admin_notification_stats() from public, anon, authenticated;
grant execute on function public.claim_notifications(int), public.finish_notification(uuid, text, text, text) to service_role;
grant execute on function public.admin_notification_stats() to authenticated, service_role;
