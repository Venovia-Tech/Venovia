-- VENOVIA — Migrasi 2: listing (venue, klub, acara), denah, kursi, aset POV

create type public.venue_category as enum ('ballroom', 'hotel', 'convention_hall', 'wedding', 'stadium', 'arena', 'meeting_room', 'private_space', 'outdoor');
create type public.club_type as enum ('club', 'lounge', 'bar', 'rooftop');
create type public.event_category as enum ('konser', 'festival', 'olahraga', 'pertunjukan', 'nightlife', 'konferensi', 'lainnya');
create type public.seating_mode as enum ('general_admission', 'seated', 'mixed');

-- ---------- Denah (dipakai venue, klub, dan acara) ----------
-- Satuan koordinat bebas tapi konsisten (situs memakai 0–100 × 0–80). elements = panggung, zona, bar, dsb.
create table public.floor_plans (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  name text not null,
  width numeric(8,2) not null default 100 check (width > 0),
  depth numeric(8,2) not null default 80 check (depth > 0),
  elements jsonb not null default '[]'::jsonb check (jsonb_typeof(elements) = 'array'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index floor_plans_partner_idx on public.floor_plans (partner_id);

-- ---------- Venue (sewa) ----------
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,100}$'),
  name text not null check (char_length(name) between 2 and 140),
  category public.venue_category not null,
  city_id text not null references public.cities (id),
  area text,
  address text,
  lat numeric(9,6) check (lat between -90 and 90),
  lng numeric(9,6) check (lng between -180 and 180),
  description text check (char_length(description) <= 5000),
  amenities text[] not null default '{}',
  event_kinds text[] not null default '{}',
  cover_url text,
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  capacity_max int check (capacity_max > 0), -- ringkasan untuk filter (diisi dari ruang terbesar)
  price_from bigint check (price_from >= 0),  -- ringkasan untuk filter/sort (Rupiah)
  cancellation_policy text,
  response_time text,
  status public.listing_status not null default 'draft',
  moderation_note text,
  is_featured boolean not null default false,
  is_demo boolean not null default false,
  rating_avg numeric(3,2) not null default 0,
  rating_count int not null default 0,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(area, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index venues_public_idx on public.venues (status, city_id, category);
create index venues_partner_idx on public.venues (partner_id);
create index venues_search_idx on public.venues using gin (search);
create index venues_price_idx on public.venues (price_from);

create table public.venue_spaces (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues (id) on delete cascade,
  name text not null,
  floor_plan_id uuid references public.floor_plans (id) on delete set null,
  capacity_seated int check (capacity_seated >= 0),
  capacity_standing int check (capacity_standing >= 0),
  size_m2 numeric(10,2) check (size_m2 > 0),
  layouts jsonb not null default '[]'::jsonb, -- [{"name":"Teater","capacity":1200}]
  price_per_hour bigint check (price_per_hour >= 0),
  price_per_day bigint check (price_per_day >= 0),
  min_hours int not null default 1 check (min_hours between 1 and 72),
  deposit_pct int not null default 30 check (deposit_pct between 0 and 100),
  buffer_minutes int not null default 60 check (buffer_minutes between 0 and 1440), -- jeda bersih-bersih antar booking
  requires_approval boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (price_per_hour is not null or price_per_day is not null)
);
create index venue_spaces_venue_idx on public.venue_spaces (venue_id);

create table public.venue_packages (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.venue_spaces (id) on delete cascade,
  name text not null,
  description text,
  price bigint not null check (price >= 0),
  unit text not null check (unit in ('per_event', 'per_day', 'per_hour', 'per_pax')),
  min_pax int check (min_pax > 0),
  includes text[] not null default '{}',
  is_active boolean not null default true,
  sort int not null default 100
);
create index venue_packages_space_idx on public.venue_packages (space_id);

-- Blokir manual dari mitra (renovasi, acara internal, dsb.)
create table public.venue_space_blocks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.venue_spaces (id) on delete cascade,
  period tstzrange not null check (not isempty(period)),
  reason text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index venue_space_blocks_idx on public.venue_space_blocks using gist (space_id, period);

-- ---------- Klub, lounge, bar (reservasi meja) ----------
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,100}$'),
  name text not null,
  type public.club_type not null,
  city_id text not null references public.cities (id),
  area text,
  address text,
  lat numeric(9,6), lng numeric(9,6),
  description text check (char_length(description) <= 5000),
  music text[] not null default '{}',
  dress_code text,
  min_age int not null default 21 check (min_age between 0 and 99),
  schedule jsonb not null default '{}'::jsonb, -- {"fri":{"open":"22:00","close":"04:00"},...}
  cover_url text,
  photos jsonb not null default '[]'::jsonb,
  floor_plan_id uuid references public.floor_plans (id) on delete set null,
  hold_minutes int not null default 10 check (hold_minutes between 2 and 60),
  cancellation_policy text,
  status public.listing_status not null default 'draft',
  moderation_note text,
  is_featured boolean not null default false,
  is_demo boolean not null default false,
  rating_avg numeric(3,2) not null default 0,
  rating_count int not null default 0,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(area, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clubs_public_idx on public.clubs (status, city_id, type);
create index clubs_partner_idx on public.clubs (partner_id);
create index clubs_search_idx on public.clubs using gin (search);

create type public.table_category as enum ('vip', 'stage', 'sofa', 'regular', 'bar');

create table public.club_tables (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9-]{1,12}$'),
  category public.table_category not null,
  capacity int not null check (capacity between 1 and 100),
  min_spend bigint not null check (min_spend >= 0),
  deposit_amount bigint not null check (deposit_amount >= 0),
  -- posisi di denah
  x numeric(6,2) not null, y numeric(6,2) not null,
  w numeric(6,2), h numeric(6,2), r numeric(6,2),
  is_active boolean not null default true,
  unique (club_id, code),
  check (deposit_amount <= min_spend or min_spend = 0)
);
create index club_tables_club_idx on public.club_tables (club_id);

-- Sesi = malam operasional tertentu. Ketersediaan meja dihitung per sesi.
create table public.club_sessions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  session_date date not null,
  name text not null default 'Malam',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  min_spend_multiplier numeric(4,2) not null default 1 check (min_spend_multiplier between 0.5 and 5), -- mis. malam tahun baru
  note text,
  unique (club_id, session_date, name),
  check (ends_at > starts_at)
);
create index club_sessions_lookup_idx on public.club_sessions (club_id, session_date);

-- Meja yang ditutup mitra untuk sesi tertentu
create table public.club_table_blocks (
  table_id uuid not null references public.club_tables (id) on delete cascade,
  session_id uuid not null references public.club_sessions (id) on delete cascade,
  reason text,
  primary key (table_id, session_id)
);

-- ---------- Acara (tiket) ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete restrict, -- penyelenggara
  venue_id uuid references public.venues (id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,100}$'),
  title text not null check (char_length(title) between 2 and 160),
  category public.event_category not null,
  city_id text not null references public.cities (id),
  venue_name text not null,
  address text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  doors_open_at timestamptz,
  description text check (char_length(description) <= 8000),
  lineup text[] not null default '{}',
  cover_url text,
  photos jsonb not null default '[]'::jsonb,
  seating_mode public.seating_mode not null default 'general_admission',
  floor_plan_id uuid references public.floor_plans (id) on delete set null,
  sales_start timestamptz,
  sales_end timestamptz,
  hold_minutes int not null default 10 check (hold_minutes between 2 and 60),
  min_age int check (min_age between 0 and 99),
  cancellation_policy text,
  status public.listing_status not null default 'draft',
  moderation_note text,
  is_featured boolean not null default false,
  is_demo boolean not null default false,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(venue_name, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (sales_end is null or sales_start is null or sales_end > sales_start)
);
create index events_public_idx on public.events (status, city_id, category, starts_at);
create index events_partner_idx on public.events (partner_id);
create index events_search_idx on public.events using gin (search);

create table public.ticket_categories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null,
  description text,
  price bigint not null check (price >= 0),
  is_seated boolean not null default false,
  quantity_total int not null check (quantity_total >= 0),
  -- dialokasikan = sedang ditahan + terjual. Dikunci baris (FOR UPDATE) saat checkout → tidak bisa oversell.
  quantity_allocated int not null default 0,
  max_per_order int not null default 6 check (max_per_order between 1 and 20),
  sales_start timestamptz,
  sales_end timestamptz,
  sort int not null default 100,
  color text,
  is_active boolean not null default true,
  unique (event_id, name),
  check (quantity_allocated >= 0 and quantity_allocated <= quantity_total)
);
create index ticket_categories_event_idx on public.ticket_categories (event_id);

create table public.seats (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  category_id uuid not null references public.ticket_categories (id) on delete cascade,
  section text not null,
  row_label text not null,
  seat_number int not null check (seat_number > 0),
  x numeric(6,2), y numeric(6,2),
  is_blocked boolean not null default false, -- kursi tidak dijual (kamera, produksi)
  unique (event_id, section, row_label, seat_number)
);
create index seats_category_idx on public.seats (category_id);

-- ---------- Aset POV / 3D ----------
-- is_demo = simulasi (wajib diberi label di UI). is_verified = foto/model asli yang sudah dicek tim.
create table public.pov_assets (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  venue_space_id uuid references public.venue_spaces (id) on delete cascade,
  club_id uuid references public.clubs (id) on delete cascade,
  club_table_id uuid references public.club_tables (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  section text, -- untuk acara: section kursi
  asset_type text not null check (asset_type in ('scene_3d', 'model_glb', 'panorama_360', 'photo')),
  url text, -- kosong untuk scene_3d prosedural
  scene_key text, -- nama adegan prosedural di frontend (mis. "club", "arena")
  caption text,
  is_demo boolean not null default true,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  check (num_nonnulls(venue_space_id, club_id, club_table_id, event_id) >= 1),
  check (not (is_demo and is_verified))
);
create index pov_assets_targets_idx on public.pov_assets (club_id, event_id, venue_space_id);

create trigger venues_touch before update on public.venues for each row execute function public.touch_updated_at();
create trigger clubs_touch before update on public.clubs for each row execute function public.touch_updated_at();
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();
create trigger floor_plans_touch before update on public.floor_plans for each row execute function public.touch_updated_at();

-- Moderasi: mitra hanya boleh draft / pending_review / archived. published & rejected hanya oleh admin/moderator.
-- Mitra juga harus sudah terverifikasi untuk mengajukan review.
create or replace function public.guard_listing_status()
returns trigger language plpgsql set search_path = '' as $$
declare v_staff boolean := public.is_staff(array['admin', 'moderator']::public.staff_role[])
  or auth.role() = 'service_role' or current_setting('venovia.trusted', true) = 'on';
begin
  if v_staff then return new; end if;
  if tg_op = 'UPDATE' and new.partner_id is distinct from old.partner_id then
    raise exception 'Listing tidak bisa dipindah ke mitra lain' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.is_featured is distinct from old.is_featured or new.is_demo is distinct from old.is_demo) then
    raise exception 'Hanya admin yang bisa mengubah sorotan/label demo' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (new.is_featured or new.is_demo) then
    new.is_featured := false; new.is_demo := false;
  end if;
  -- rating hanya dihitung sistem dari ulasan
  if to_jsonb(new) ? 'rating_avg' and ((to_jsonb(new) ->> 'rating_avg') is distinct from (case when tg_op = 'UPDATE' then to_jsonb(old) ->> 'rating_avg' else '0.00' end)
     or (to_jsonb(new) ->> 'rating_count') is distinct from (case when tg_op = 'UPDATE' then to_jsonb(old) ->> 'rating_count' else '0' end)) then
    raise exception 'Rating dihitung otomatis dari ulasan' using errcode = '42501';
  end if;
  if new.status in ('published', 'rejected') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception 'Status % hanya bisa diberikan oleh tim VENOVIA', new.status using errcode = '42501';
  end if;
  if new.status = 'pending_review' and not public.is_verified_partner_member(new.partner_id) then
    raise exception 'Akun mitra harus terverifikasi sebelum mengajukan listing' using errcode = '42501';
  end if;
  -- Mengubah listing yang sudah tayang mengembalikannya ke review? Tidak: cukup dicatat audit. (Kebijakan bisa diperketat.)
  return new;
end $$;
create trigger venues_guard before insert or update on public.venues for each row execute function public.guard_listing_status();
create trigger clubs_guard before insert or update on public.clubs for each row execute function public.guard_listing_status();
create trigger events_guard before insert or update on public.events for each row execute function public.guard_listing_status();

-- Inventaris tiket (quantity_allocated) hanya boleh diubah fungsi booking
create or replace function public.guard_ticket_category()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('venovia.trusted', true) = 'on' or auth.role() = 'service_role' then return new; end if;
  if tg_op = 'INSERT' then new.quantity_allocated := 0; return new; end if;
  if new.quantity_allocated is distinct from old.quantity_allocated then
    raise exception 'Inventaris tiket hanya diubah oleh sistem booking' using errcode = '42501';
  end if;
  if new.quantity_total < old.quantity_allocated then
    raise exception 'Kuota tidak boleh lebih kecil dari tiket yang sudah dialokasikan (%)', old.quantity_allocated using errcode = '23514';
  end if;
  return new;
end $$;
create trigger ticket_categories_guard before insert or update on public.ticket_categories for each row execute function public.guard_ticket_category();
