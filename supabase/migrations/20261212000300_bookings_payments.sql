-- VENOVIA — Migrasi 3: booking terpadu, penahanan inventaris, pembayaran, komisi, tiket, check-in

create type public.booking_status as enum (
  'draft', 'pending', 'held', 'awaiting_payment', 'confirmed', 'cancelled', 'expired', 'completed', 'refunded'
);
create type public.hold_state as enum ('active', 'converted', 'released', 'expired');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'expired', 'refunded', 'partially_refunded');

-- ---------- Booking ----------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^VNV-[A-Z0-9]{8}$'),
  customer_id uuid not null references auth.users (id) on delete restrict,
  partner_id uuid not null references public.partners (id) on delete restrict,
  pillar public.pillar not null,
  status public.booking_status not null default 'draft',
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 80),
  -- target (satu sesuai pilar)
  venue_id uuid references public.venues (id),
  space_id uuid references public.venue_spaces (id),
  package_id uuid references public.venue_packages (id),
  club_id uuid references public.clubs (id),
  session_id uuid references public.club_sessions (id),
  event_id uuid references public.events (id),
  starts_at timestamptz,
  ends_at timestamptz,
  guest_count int check (guest_count between 1 and 100000),
  contact_name text check (char_length(contact_name) <= 120),
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+?[0-9]{8,15}$'),
  notes text check (char_length(notes) <= 2000),
  -- uang (Rupiah, bilangan bulat) — SELALU dihitung server
  currency text not null default 'IDR' check (currency = 'IDR'),
  subtotal bigint not null default 0 check (subtotal >= 0),
  min_spend bigint not null default 0 check (min_spend >= 0), -- reservasi meja: belanja minimum di tempat
  amount_due_now bigint not null default 0 check (amount_due_now >= 0), -- deposit / bayar penuh
  amount_paid bigint not null default 0 check (amount_paid >= 0),
  amount_refunded bigint not null default 0 check (amount_refunded >= 0),
  hold_expires_at timestamptz,
  partner_decision_note text,
  cancel_reason text,
  cancelled_by uuid references auth.users (id),
  cancelled_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  check (amount_refunded <= amount_paid),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (case pillar
    when 'venue_rental' then space_id is not null and starts_at is not null and ends_at is not null
    when 'table_reservation' then session_id is not null
    when 'event_ticket' then event_id is not null end)
);
create index bookings_customer_idx on public.bookings (customer_id, created_at desc);
create index bookings_partner_idx on public.bookings (partner_id, status, created_at desc);
create index bookings_status_expiry_idx on public.bookings (status, hold_expires_at) where status in ('held', 'awaiting_payment');
create index bookings_event_idx on public.bookings (event_id) where event_id is not null;
create index bookings_session_idx on public.bookings (session_id) where session_id is not null;

create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  item_type text not null check (item_type in ('space_rental', 'package', 'table', 'ticket_ga', 'ticket_seat', 'fee')),
  table_id uuid references public.club_tables (id),
  category_id uuid references public.ticket_categories (id),
  seat_id uuid references public.seats (id),
  package_id uuid references public.venue_packages (id),
  description text not null,
  quantity int not null default 1 check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0),
  amount bigint not null check (amount >= 0),
  check (amount = unit_price * quantity)
);
create index booking_items_booking_idx on public.booking_items (booking_id);

create table public.booking_status_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index booking_status_history_idx on public.booking_status_history (booking_id, created_at);

-- ---------- Penahanan inventaris (satu tabel untuk 3 pilar) ----------
-- Hold 'active' (sementara) dan 'converted' (sudah terkonfirmasi) sama-sama MENGUNCI sumber daya.
-- Kunci dijamin oleh constraint database, jadi dua transaksi bersamaan tidak mungkin sama-sama menang.
create table public.inventory_holds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  kind text not null check (kind in ('space', 'table', 'seat', 'ga')),
  space_id uuid references public.venue_spaces (id),
  period tstzrange,
  table_id uuid references public.club_tables (id),
  session_id uuid references public.club_sessions (id),
  seat_id uuid references public.seats (id),
  category_id uuid references public.ticket_categories (id),
  quantity int not null default 1 check (quantity > 0),
  state public.hold_state not null default 'active',
  expires_at timestamptz, -- null = tidak kedaluwarsa (sudah converted)
  created_at timestamptz not null default now(),
  released_at timestamptz,
  check (case kind
    when 'space' then space_id is not null and period is not null
    when 'table' then table_id is not null and session_id is not null
    when 'seat' then seat_id is not null and category_id is not null
    when 'ga' then category_id is not null end),
  check (state <> 'active' or expires_at is not null),
  -- ruang venue: tidak boleh ada dua periode yang beririsan untuk ruang yang sama
  constraint inventory_holds_space_no_overlap exclude using gist (space_id with =, period with &&)
    where (kind = 'space' and state in ('active', 'converted'))
);
create unique index inventory_holds_table_once on public.inventory_holds (table_id, session_id)
  where kind = 'table' and state in ('active', 'converted');
create unique index inventory_holds_seat_once on public.inventory_holds (seat_id)
  where kind = 'seat' and state in ('active', 'converted');
create index inventory_holds_booking_idx on public.inventory_holds (booking_id);
create index inventory_holds_expiry_idx on public.inventory_holds (expires_at) where state = 'active';
create index inventory_holds_session_idx on public.inventory_holds (session_id) where kind = 'table';
create index inventory_holds_category_idx on public.inventory_holds (category_id) where kind in ('seat', 'ga');

-- ---------- Pembayaran ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  provider text not null check (provider in ('xendit', 'manual')),
  provider_ref text, -- id invoice/payment request Xendit
  external_id text not null unique, -- id yang kita kirim ke Xendit (dipakai mencocokkan webhook)
  kind text not null check (kind in ('deposit', 'full', 'balance')),
  amount bigint not null check (amount > 0),
  status public.payment_status not null default 'pending',
  method text,
  checkout_url text,
  expires_at timestamptz,
  paid_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index payments_booking_idx on public.payments (booking_id);

-- Setiap webhook dicatat sekali (idempoten): event yang sama dikirim ulang → diabaikan.
create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  event_key text not null, -- id unik event dari provider (atau hash payload)
  payment_external_id text,
  event_type text,
  payload jsonb not null,
  signature_valid boolean not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  process_result text,
  unique (provider, event_key)
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  payment_id uuid references public.payments (id),
  amount bigint not null check (amount > 0),
  reason text not null check (char_length(reason) between 3 and 2000),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'processing', 'completed', 'failed')),
  provider_ref text,
  requested_by uuid references auth.users (id),
  decided_by uuid references auth.users (id),
  decision_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  completed_at timestamptz
);
create index refunds_booking_idx on public.refunds (booking_id);
create index refunds_status_idx on public.refunds (status);

-- ---------- Komisi ----------
-- Aturan (diputuskan 2026-12-02): meja 10% dari deposit; sewa venue 5% (maks Rp5 jt/acara);
-- dihitung hanya bila tamu check-in / acara terlaksana. Komisi tiket acara: belum diputuskan (tidak ada aturan → tidak dihitung).
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  pillar public.pillar not null,
  partner_id uuid references public.partners (id) on delete cascade, -- null = aturan umum
  basis text not null check (basis in ('deposit', 'min_spend', 'booking_total')),
  rate_bps int not null check (rate_bps between 0 and 10000), -- 1000 bps = 10%
  cap_amount bigint check (cap_amount > 0),
  active_from timestamptz not null default now(),
  active_until timestamptz,
  note text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index commission_rules_lookup_idx on public.commission_rules (pillar, partner_id, active_from desc);

create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete restrict,
  partner_id uuid not null references public.partners (id),
  pillar public.pillar not null,
  rule_id uuid references public.commission_rules (id),
  base_amount bigint not null check (base_amount >= 0),
  rate_bps int not null,
  cap_amount bigint,
  amount bigint not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'earned', 'void')),
  earned_at timestamptz,
  payout_id uuid,
  created_at timestamptz not null default now()
);
create index commissions_partner_idx on public.commissions (partner_id, status);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id),
  period_start date not null,
  period_end date not null,
  gross_amount bigint not null default 0,
  commission_amount bigint not null default 0,
  refund_amount bigint not null default 0,
  net_amount bigint not null default 0,
  status text not null default 'draft' check (status in ('draft', 'approved', 'processing', 'paid', 'failed')),
  provider_ref text,
  approved_by uuid references auth.users (id),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (partner_id, period_start, period_end)
);
alter table public.commissions add constraint commissions_payout_fk foreign key (payout_id) references public.payouts (id);

create table public.payout_items (
  payout_id uuid not null references public.payouts (id) on delete cascade,
  booking_id uuid not null references public.bookings (id),
  gross_amount bigint not null,
  commission_amount bigint not null,
  primary key (payout_id, booking_id)
);
create unique index payout_items_booking_once on public.payout_items (booking_id);

-- ---------- Tiket / pass masuk (QR) ----------
-- QR berisi token acak 256-bit. Database hanya menyimpan hash-nya, jadi kode tidak bisa ditebak/dipalsukan.
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  booking_item_id uuid references public.booking_items (id) on delete cascade,
  kind text not null check (kind in ('event_ticket', 'table_pass', 'venue_pass')),
  event_id uuid references public.events (id),
  session_id uuid references public.club_sessions (id),
  space_id uuid references public.venue_spaces (id),
  category_id uuid references public.ticket_categories (id),
  seat_id uuid references public.seats (id),
  label text not null, -- "VIP · A1-3-7", "Meja V2", dst.
  holder_name text,
  token_hash bytea not null unique,
  status text not null default 'valid' check (status in ('valid', 'used', 'void')),
  issued_at timestamptz not null default now(),
  used_at timestamptz,
  voided_at timestamptz
);
create index tickets_booking_idx on public.tickets (booking_id);
create index tickets_event_idx on public.tickets (event_id) where event_id is not null;

-- Token mentah disimpan terpisah, hanya bisa dibaca pemilik booking (untuk menampilkan QR lagi).
create table public.ticket_secrets (
  ticket_id uuid primary key references public.tickets (id) on delete cascade,
  token text not null
);

create table public.checkins (
  id bigint generated always as identity primary key,
  ticket_id uuid references public.tickets (id),
  booking_id uuid references public.bookings (id),
  partner_id uuid references public.partners (id),
  scanned_by uuid references auth.users (id),
  result text not null check (result in ('ok', 'already_used', 'invalid', 'wrong_venue', 'void', 'not_today', 'unpaid')),
  device text,
  created_at timestamptz not null default now()
);
create index checkins_partner_idx on public.checkins (partner_id, created_at desc);
create index checkins_ticket_idx on public.checkins (ticket_id);

create trigger bookings_touch before update on public.bookings for each row execute function public.touch_updated_at();
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();
