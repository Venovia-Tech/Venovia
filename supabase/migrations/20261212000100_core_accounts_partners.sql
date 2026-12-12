-- VENOVIA — Migrasi 1: fondasi, akun, peran, mitra
-- Semua tabel memakai RLS (diaktifkan di migrasi kebijakan). Tulis data penting hanya lewat fungsi server.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------- Tipe ----------
create type public.staff_role as enum ('admin', 'finance', 'support', 'moderator');
create type public.partner_type as enum ('venue_owner', 'hotel', 'ballroom', 'club_lounge', 'event_organizer', 'promoter');
create type public.partner_status as enum ('draft', 'submitted', 'verified', 'rejected', 'suspended');
create type public.member_role as enum ('owner', 'manager', 'staff');
create type public.listing_status as enum ('draft', 'pending_review', 'published', 'rejected', 'archived');
create type public.pillar as enum ('venue_rental', 'table_reservation', 'event_ticket');

-- ---------- Kota ----------
create table public.cities (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  province text,
  sort int not null default 100
);

-- ---------- Profil pengguna (1:1 dengan auth.users) ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  phone text check (phone is null or phone ~ '^\+?[0-9]{8,15}$'),
  avatar_url text,
  city_id text references public.cities (id),
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Peran staf VENOVIA (admin dsb). Pelanggan = semua user login; mitra = anggota partner_members.
create table public.staff_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.staff_role not null,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------- Mitra ----------
create table public.partners (
  id uuid primary key default gen_random_uuid(),
  type public.partner_type not null,
  display_name text not null check (char_length(display_name) between 2 and 120),
  legal_name text check (char_length(legal_name) <= 200),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or phone ~ '^\+?[0-9]{8,15}$'),
  city_id text references public.cities (id),
  address text,
  tax_id text, -- NPWP
  bank_name text,
  bank_account_name text,
  bank_account_last4 text check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{4}$'),
  payout_account_ref text, -- ID sub-account/payout Xendit (bukan nomor rekening penuh)
  status public.partner_status not null default 'draft',
  status_note text,
  submitted_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references auth.users (id),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index partners_status_idx on public.partners (status);

create table public.partner_members (
  partner_id uuid not null references public.partners (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (partner_id, user_id)
);
create index partner_members_user_idx on public.partner_members (user_id);

create table public.partner_documents (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  doc_type text not null check (doc_type in ('ktp', 'npwp', 'nib', 'akta', 'izin_usaha', 'rekening', 'lainnya')),
  storage_path text not null, -- path di bucket privat "partner-docs"
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  review_note text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  uploaded_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index partner_documents_partner_idx on public.partner_documents (partner_id);

-- ---------- Helper otorisasi (dipakai RLS & fungsi) ----------
create or replace function public.is_staff(p_roles public.staff_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_roles s
    where s.user_id = auth.uid() and (p_roles is null or s.role = any (p_roles))
  )
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff(array['admin']::public.staff_role[])
$$;

-- Anggota mitra dengan peran minimal tertentu (owner > manager > staff)
create or replace function public.is_partner_member(p_partner uuid, p_min public.member_role default 'staff')
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.partner_members m
    where m.partner_id = p_partner and m.user_id = auth.uid()
      and case p_min when 'owner' then m.role = 'owner'
                     when 'manager' then m.role in ('owner', 'manager')
                     else true end
  )
$$;

create or replace function public.is_verified_partner_member(p_partner uuid, p_min public.member_role default 'staff')
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_partner_member(p_partner, p_min)
     and exists (select 1 from public.partners p where p.id = p_partner and p.status = 'verified')
$$;

-- updated_at otomatis
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger partners_touch before update on public.partners for each row execute function public.touch_updated_at();

-- Profil dibuat otomatis saat user mendaftar
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Mitra tidak boleh mengubah kolom verifikasi/status sendiri (kecuali draft -> submitted lewat fungsi)
create or replace function public.guard_partner_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_staff(array['admin', 'moderator']::public.staff_role[]) or auth.role() = 'service_role'
     or current_setting('venovia.trusted', true) = 'on' then
    return new;
  end if;
  if new.status is distinct from old.status or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by or new.payout_account_ref is distinct from old.payout_account_ref
     or new.slug is distinct from old.slug then
    raise exception 'Kolom ini hanya bisa diubah oleh admin VENOVIA' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger partners_guard before update on public.partners for each row execute function public.guard_partner_update();

-- Kunci pengaturan sederhana (isi beranda, dsb.) — dikelola admin
create table public.site_content (
  key text primary key check (key ~ '^[a-z0-9_.-]+$'),
  value jsonb not null,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);
