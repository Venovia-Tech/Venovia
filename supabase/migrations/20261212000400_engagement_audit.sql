-- VENOVIA — Migrasi 4: ulasan, favorit, notifikasi, dukungan, log audit

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete cascade, -- 1 ulasan per booking selesai
  customer_id uuid not null references auth.users (id) on delete cascade,
  venue_id uuid references public.venues (id) on delete cascade,
  club_id uuid references public.clubs (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  title text check (char_length(title) <= 120),
  body text check (char_length(body) <= 3000),
  status text not null default 'published' check (status in ('published', 'hidden', 'flagged')),
  partner_reply text check (char_length(partner_reply) <= 2000),
  moderated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(venue_id, club_id, event_id) = 1)
);
create index reviews_targets_idx on public.reviews (venue_id, club_id, event_id) where status = 'published';

create table public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('venue', 'club', 'event')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, target_type, target_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  booking_id uuid references public.bookings (id) on delete cascade,
  read_at timestamptz,
  email_status text check (email_status in ('queued', 'sent', 'failed', 'skipped')),
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_email_queue_idx on public.notifications (created_at) where email_status = 'queued';

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  booking_id uuid references public.bookings (id) on delete set null,
  partner_id uuid references public.partners (id) on delete set null,
  category text not null check (category in ('booking', 'payment', 'refund', 'account', 'partner', 'other')),
  subject text not null check (char_length(subject) between 3 and 160),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  assigned_to uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_requests_user_idx on public.support_requests (user_id, created_at desc);
create index support_requests_status_idx on public.support_requests (status, created_at);

create table public.support_messages (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.support_requests (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  is_staff boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index support_messages_request_idx on public.support_messages (request_id, created_at);

-- Log audit hanya bisa ditambah (append-only), tidak bisa diubah/dihapus lewat API.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create or replace function public.audit(p_action text, p_entity text, p_entity_id text, p_data jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, actor_role, action, entity, entity_id, data)
  values (auth.uid(), coalesce(auth.role(), current_user), p_action, p_entity, p_entity_id, p_data)
$$;

create or replace function public.forbid_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Tabel % bersifat append-only', tg_table_name using errcode = '42501'; end $$;
create trigger audit_logs_append_only before update or delete on public.audit_logs for each row execute function public.forbid_mutation();

-- Audit otomatis untuk perubahan penting yang dilakukan staf/mitra
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.audit(lower(tg_op), tg_table_name,
    coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, null),
    case when tg_op = 'UPDATE' then jsonb_build_object('status_from', to_jsonb(old) ->> 'status', 'status_to', to_jsonb(new) ->> 'status')
         else null end);
  return coalesce(new, old);
end $$;
create trigger partners_audit after insert or update or delete on public.partners for each row execute function public.audit_row_change();
create trigger venues_audit after insert or update or delete on public.venues for each row execute function public.audit_row_change();
create trigger clubs_audit after insert or update or delete on public.clubs for each row execute function public.audit_row_change();
create trigger events_audit after insert or update or delete on public.events for each row execute function public.audit_row_change();
create trigger commission_rules_audit after insert or update or delete on public.commission_rules for each row execute function public.audit_row_change();
create trigger refunds_audit after insert or update on public.refunds for each row execute function public.audit_row_change();
create trigger payouts_audit after insert or update on public.payouts for each row execute function public.audit_row_change();

create trigger support_requests_touch before update on public.support_requests for each row execute function public.touch_updated_at();

-- Rata-rata rating listing diperbarui otomatis
create or replace function public.refresh_rating()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform set_config('venovia.trusted', 'on', true);
  r := coalesce(new, old);
  if r.venue_id is not null then
    update public.venues v set rating_avg = coalesce(s.a, 0), rating_count = coalesce(s.c, 0)
    from (select avg(rating)::numeric(3,2) a, count(*) c from public.reviews where venue_id = r.venue_id and status = 'published') s
    where v.id = r.venue_id;
  elsif r.club_id is not null then
    update public.clubs v set rating_avg = coalesce(s.a, 0), rating_count = coalesce(s.c, 0)
    from (select avg(rating)::numeric(3,2) a, count(*) c from public.reviews where club_id = r.club_id and status = 'published') s
    where v.id = r.club_id;
  end if;
  return null;
end $$;
create trigger reviews_rating after insert or update or delete on public.reviews for each row execute function public.refresh_rating();
