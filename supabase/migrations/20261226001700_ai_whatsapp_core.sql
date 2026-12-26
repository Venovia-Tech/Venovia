-- VENOVIA AI OPERATIONS — Migrasi 17: percakapan WhatsApp, pelanggan, log AI, dan fungsi untuk AI.
-- Prinsip:
--  * Satu sumber reservasi: AI memakai mesin booking yang sama dengan website (hold_table, prepare_payment).
--  * AI tidak pernah menulis tabel langsung. Semua lewat fungsi di sini, hanya untuk service_role (Edge Function).
--  * Identitas pelanggan selalu diambil dari percakapan (nomor WhatsApp yang diverifikasi Meta), bukan dari isi pesan / keluaran AI.

-- ---------- Pelanggan (kontak) ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  wa_phone text unique check (wa_phone is null or wa_phone ~ '^[0-9]{8,15}$'), -- format Meta: 628xxxx (tanpa +)
  wa_user_id text unique check (char_length(wa_user_id) <= 200),                -- ID Meta bila nomor disembunyikan (username WhatsApp)
  user_id uuid references auth.users (id) on delete set null,                   -- akun VENOVIA (dibuat saat reservasi pertama)
  display_name text check (char_length(display_name) <= 120),
  notes text check (char_length(notes) <= 2000),
  is_blocked boolean not null default false,
  is_test boolean not null default false,                                       -- uji coba dari dashboard, bukan pelanggan sungguhan
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  check (is_test or wa_phone is not null or wa_user_id is not null)
);
create index customers_user_idx on public.customers (user_id) where user_id is not null;
create index customers_seen_idx on public.customers (last_seen_at desc);

-- ---------- Percakapan ----------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'playground')),
  handler text not null default 'ai' check (handler in ('ai', 'human')),  -- siapa yang menjawab sekarang
  ai_enabled boolean not null default true,                               -- admin bisa mematikan AI khusus percakapan ini
  ai_resume_at timestamptz,                                               -- balasan dari aplikasi WA Business: AI kembali setelah jeda
  needs_human boolean not null default false,                             -- menunggu admin
  handover_reason text,
  handover_at timestamptz,
  assigned_to uuid references auth.users (id) on delete set null,
  unread_count int not null default 0,
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,                                            -- penentu jendela layanan 24 jam Meta
  lock_token uuid,
  lock_until timestamptz,
  fail_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (customer_id, channel)
);
create index conversations_recent_idx on public.conversations (last_message_at desc);
create index conversations_needs_human_idx on public.conversations (handover_at) where needs_human;

-- ---------- Pesan ----------
create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  sender text not null check (sender in ('customer', 'ai', 'admin', 'app', 'system')), -- app = dibalas dari aplikasi WhatsApp Business
  wa_message_id text unique,                                                             -- pencegah pesan ganda
  type text not null default 'text',
  body text check (char_length(body) <= 8000),
  payload jsonb,
  status text not null check (status in ('received', 'queued', 'sending', 'sent', 'delivered', 'read', 'failed')),
  error text,
  attempts int not null default 0,
  claimed_at timestamptz,
  handled_at timestamptz,                                                                -- pesan masuk: sudah dijawab / tidak perlu dijawab
  admin_id uuid references auth.users (id) on delete set null,
  booking_id uuid references public.bookings (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((direction = 'in') = (sender = 'customer'))
);
create index messages_conversation_idx on public.messages (conversation_id, id desc);
create index messages_unhandled_idx on public.messages (conversation_id, id) where direction = 'in' and handled_at is null;
create index messages_queue_idx on public.messages (id) where direction = 'out' and status in ('queued', 'sending');
create index messages_created_idx on public.messages (created_at);

-- ---------- Log aktivitas AI ----------
create table public.ai_logs (
  id bigint generated always as identity primary key,
  conversation_id uuid references public.conversations (id) on delete cascade,
  run_id uuid,
  kind text not null check (kind in ('model', 'tool', 'guard', 'handover', 'error')),
  model text,
  tool_name text,
  input jsonb,
  output jsonb,
  ok boolean not null default true,
  error text,
  input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int,
  cost_usd numeric(12,6),
  latency_ms int,
  created_at timestamptz not null default now()
);
create index ai_logs_conversation_idx on public.ai_logs (conversation_id, id desc);
create index ai_logs_created_idx on public.ai_logs (created_at desc);

-- ---------- Pengaturan AI (satu baris) ----------
create table public.ai_settings (
  id int primary key default 1 check (id = 1),
  -- off = AI tidak pernah membalas; test = hanya nomor di test_numbers; live = semua pelanggan
  mode text not null default 'off' check (mode in ('off', 'test', 'live')),
  test_numbers text[] not null default '{}',
  model text not null default 'claude-opus-5-6' check (model in ('claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5')),
  effort text not null default 'medium' check (effort in ('low', 'medium', 'high')),
  assistant_name text not null default 'Asisten VENOVIA' check (char_length(assistant_name) between 2 and 60),
  business_info text not null default '' check (char_length(business_info) <= 8000),
  handover_message text not null default 'Baik, saya sambungkan dengan tim VENOVIA. Mohon tunggu sebentar ya.' check (char_length(handover_message) between 5 and 500),
  app_reply_pause_minutes int not null default 720 check (app_reply_pause_minutes between 5 and 10080),
  max_replies_per_hour int not null default 30 check (max_replies_per_hour between 1 and 200),
  max_replies_per_day int not null default 1000 check (max_replies_per_day between 1 and 100000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.ai_settings (id) values (1) on conflict do nothing;

-- Asal booking: percakapan tempat booking dibuat (null = website)
alter table public.bookings add column if not exists conversation_id uuid references public.conversations (id) on delete set null;
create index if not exists bookings_conversation_idx on public.bookings (conversation_id) where conversation_id is not null;
-- Diisi saat insert (bukan sesudahnya) supaya kabar otomatis tetap terkirim walau booking langsung terkonfirmasi (deposit Rp0)
create or replace function public.bookings_set_conversation()
returns trigger language plpgsql set search_path = '' as $$
begin new.conversation_id := nullif(current_setting('venovia.conversation_id', true), '')::uuid; return new; end $$;
create trigger bookings_conversation before insert on public.bookings for each row execute function public.bookings_set_conversation();

-- ---------- RLS: hanya admin & layanan pelanggan yang membaca; tidak ada yang menulis langsung ----------
alter table public.customers enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_logs enable row level security;
alter table public.ai_settings enable row level security;
create policy customers_staff on public.customers for select to authenticated using (public.is_staff(array['admin', 'support']::public.staff_role[]));
create policy conversations_staff on public.conversations for select to authenticated using (public.is_staff(array['admin', 'support']::public.staff_role[]));
create policy messages_staff on public.messages for select to authenticated using (public.is_staff(array['admin', 'support']::public.staff_role[]));
create policy ai_logs_staff on public.ai_logs for select to authenticated using (public.is_staff(array['admin', 'support']::public.staff_role[]));
create policy ai_settings_staff on public.ai_settings for select to authenticated using (public.is_staff(array['admin', 'support']::public.staff_role[]));
revoke all on public.customers, public.conversations, public.messages, public.ai_logs, public.ai_settings from anon;
revoke insert, update, delete, truncate on public.customers, public.conversations, public.messages, public.ai_logs, public.ai_settings from authenticated;

-- ====================================================================================================
-- Helper
-- ====================================================================================================
create or replace function public._rp(p bigint)
returns text language sql immutable set search_path = '' as $$
  select 'Rp' || replace(trim(to_char(coalesce(p, 0), 'FM999,999,999,999,990')), ',', '.')
$$;

-- Nomor ke bentuk Meta (628xxxx)
create or replace function public._wa_digits(p text)
returns text language sql immutable set search_path = '' as $$
  select case when d ~ '^0' then '62' || substr(d, 2) else nullif(d, '') end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') d) x
$$;

create or replace function public._wib(p timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(p at time zone 'Asia/Jakarta', 'DD-MM-YYYY HH24:MI') || ' WIB'
$$;

-- Jalankan fungsi booking atas nama pelanggan. Fungsi yang sama dengan website → aturan & pencegah double booking yang sama.
create or replace function public._act_as(p_user uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
end $$;

-- Alasan AI tidak boleh membalas sekarang (null = boleh)
create or replace function public._ai_block_reason(p_conversation uuid)
returns text language plpgsql stable set search_path = '' as $$
declare v public.conversations; c public.customers; s public.ai_settings;
begin
  select * into v from public.conversations where id = p_conversation;
  if not found then return 'not_found'; end if;
  select * into c from public.customers where id = v.customer_id;
  select * into s from public.ai_settings where id = 1;
  if c.is_blocked then return 'blocked'; end if;
  if not v.ai_enabled then return 'ai_disabled'; end if;
  if v.handler = 'human' and (v.ai_resume_at is null or v.ai_resume_at > now()) then return 'human'; end if;
  if v.channel = 'playground' then return null; end if;
  if s.mode = 'off' then return 'mode_off'; end if;
  if s.mode = 'test' and not coalesce(c.wa_phone = any (s.test_numbers), false) then return 'not_test_number'; end if;
  return null;
end $$;

-- ====================================================================================================
-- Pesan masuk
-- ====================================================================================================
create or replace function public._wa_customer(p_phone text, p_user_id text, p_name text)
returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid; v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), ''); v_uid text := nullif(p_user_id, '');
begin
  if v_phone is null and v_uid is null then raise exception 'SENDER_REQUIRED' using errcode = 'P0001'; end if;
  -- satu pelanggan = satu baris, walau dua webhook tiba bersamaan
  perform pg_advisory_xact_lock(hashtextextended('venovia:wa:' || coalesce(v_phone, v_uid), 0));
  select id into v_id from public.customers where wa_phone = v_phone;
  if v_id is null and v_uid is not null then select id into v_id from public.customers where wa_user_id = v_uid; end if;
  if v_id is null then
    insert into public.customers (wa_phone, wa_user_id, display_name) values (v_phone, v_uid, left(nullif(btrim(p_name), ''), 120)) returning id into v_id;
  else
    update public.customers set
      display_name = coalesce(left(nullif(btrim(p_name), ''), 120), display_name),
      wa_phone = coalesce(wa_phone, v_phone),
      wa_user_id = case when v_uid is not null and not exists (select 1 from public.customers o where o.wa_user_id = v_uid and o.id <> v_id) then v_uid else wa_user_id end
    where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.wa_ingest_message(p_wa_message_id text, p_phone text, p_user_id text, p_name text, p_type text, p_body text,
  p_payload jsonb default null, p_sent_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_conv uuid; v_msg bigint; v_reason text; v_at timestamptz := least(coalesce(p_sent_at, now()), now());
begin
  if coalesce(p_wa_message_id, '') = '' then raise exception 'MESSAGE_ID_REQUIRED' using errcode = 'P0001'; end if;
  select conversation_id into v_conv from public.messages where wa_message_id = p_wa_message_id;
  if found then return jsonb_build_object('duplicate', true, 'conversation_id', v_conv, 'should_reply', false); end if;

  v_customer := public._wa_customer(p_phone, p_user_id, p_name);
  insert into public.conversations (customer_id) values (v_customer) on conflict (customer_id, channel) do nothing;
  select id into v_conv from public.conversations where customer_id = v_customer and channel = 'whatsapp' for update;

  insert into public.messages (conversation_id, direction, sender, wa_message_id, type, body, payload, status, created_at)
  values (v_conv, 'in', 'customer', p_wa_message_id, left(coalesce(p_type, 'text'), 40), left(p_body, 8000), p_payload, 'received', v_at)
  on conflict (wa_message_id) do nothing returning id into v_msg;
  if v_msg is null then return jsonb_build_object('duplicate', true, 'conversation_id', v_conv, 'should_reply', false); end if;

  update public.customers set last_seen_at = greatest(last_seen_at, v_at) where id = v_customer;
  update public.conversations set last_message_at = greatest(last_message_at, v_at), last_inbound_at = greatest(coalesce(last_inbound_at, v_at), v_at),
    unread_count = unread_count + 1 where id = v_conv;
  v_reason := public._ai_block_reason(v_conv);
  return jsonb_build_object('duplicate', false, 'conversation_id', v_conv, 'message_id', v_msg, 'should_reply', v_reason is null, 'reason', v_reason);
end $$;

-- Coexistence: admin membalas dari aplikasi WhatsApp Business di HP → catat, dan AI diam dulu supaya tidak menjawab bersamaan
create or replace function public.wa_record_app_reply(p_wa_message_id text, p_to_phone text, p_to_user_id text, p_type text, p_body text, p_sent_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_conv uuid; v_msg bigint; v_pause int;
begin
  if exists (select 1 from public.messages where wa_message_id = p_wa_message_id) then return jsonb_build_object('duplicate', true); end if;
  v_customer := public._wa_customer(p_to_phone, p_to_user_id, null);
  insert into public.conversations (customer_id) values (v_customer) on conflict (customer_id, channel) do nothing;
  select id into v_conv from public.conversations where customer_id = v_customer and channel = 'whatsapp' for update;
  insert into public.messages (conversation_id, direction, sender, wa_message_id, type, body, status, created_at)
  values (v_conv, 'out', 'app', p_wa_message_id, left(coalesce(p_type, 'text'), 40), left(p_body, 8000), 'sent', least(coalesce(p_sent_at, now()), now()))
  on conflict (wa_message_id) do nothing returning id into v_msg;
  if v_msg is null then return jsonb_build_object('duplicate', true); end if;
  select app_reply_pause_minutes into v_pause from public.ai_settings where id = 1;
  update public.conversations set
    -- pengambilalihan dari dashboard (tanpa batas waktu) tidak boleh berubah menjadi jeda sementara
    ai_resume_at = case when handler = 'human' and ai_resume_at is null and not needs_human then null else now() + make_interval(mins => v_pause) end,
    handler = 'human', needs_human = false, handover_reason = null, unread_count = 0, lock_token = null, lock_until = null, last_message_at = now()
  where id = v_conv;
  update public.messages set handled_at = now() where conversation_id = v_conv and direction = 'in' and handled_at is null;
  return jsonb_build_object('duplicate', false, 'conversation_id', v_conv);
end $$;

-- Status kirim dari Meta. Tidak pernah mundur (mis. "delivered" yang datang setelah "read").
create or replace function public.wa_update_status(p_wa_message_id text, p_status text, p_error text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.messages; r jsonb := '{"queued":0,"sending":1,"sent":2,"delivered":3,"read":4}'::jsonb;
begin
  if p_status not in ('sent', 'delivered', 'read', 'failed') then return 'ignored'; end if;
  select * into m from public.messages where wa_message_id = p_wa_message_id and direction = 'out' for update;
  if not found then return 'unknown_message'; end if;
  if p_status = 'failed' then
    if m.status in ('delivered', 'read') then return 'ignored'; end if;
    update public.messages set status = 'failed', error = left(coalesce(p_error, 'Gagal dikirim'), 500) where id = m.id;
    return 'failed';
  end if;
  if m.status = 'failed' or (r ->> p_status)::int <= (r ->> m.status)::int then return 'ignored'; end if;
  update public.messages set status = p_status where id = m.id;
  return p_status;
end $$;

-- ====================================================================================================
-- Giliran AI: satu percakapan dikerjakan satu proses, dan dilepas bila admin mengambil alih
-- ====================================================================================================
create or replace function public.wa_claim_turn(p_conversation_id uuid, p_message_id bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.conversations; c public.customers; s public.ai_settings; v_reason text; v_last bigint; v_token uuid := gen_random_uuid();
begin
  select * into v from public.conversations where id = p_conversation_id for update;
  if not found then return jsonb_build_object('claimed', false, 'reason', 'not_found'); end if;
  v_reason := public._ai_block_reason(v.id);
  if v_reason is not null then return jsonb_build_object('claimed', false, 'reason', v_reason); end if;
  if v.lock_until > now() then return jsonb_build_object('claimed', false, 'reason', 'busy'); end if;
  select max(id) into v_last from public.messages where conversation_id = v.id and direction = 'in' and handled_at is null;
  if v_last is null then return jsonb_build_object('claimed', false, 'reason', 'nothing_new'); end if;
  -- pelanggan masih mengetik beberapa pesan pendek: biarkan proses pesan terakhir yang menjawab semuanya
  if p_message_id is not null and v_last > p_message_id then return jsonb_build_object('claimed', false, 'reason', 'newer_message'); end if;

  select * into s from public.ai_settings where id = 1;
  select * into c from public.customers where id = v.customer_id;
  if (select count(*) from public.messages where conversation_id = v.id and sender = 'ai' and created_at > now() - interval '1 hour') >= s.max_replies_per_hour
     or (select count(*) from public.messages where sender = 'ai' and created_at > now() - interval '24 hours') >= s.max_replies_per_day then
    perform public._handover(v.id, 'Batas jumlah balasan AI tercapai', true);
    return jsonb_build_object('claimed', false, 'reason', 'rate_limited');
  end if;

  update public.conversations set lock_token = v_token, lock_until = now() + interval '3 minutes',
    handler = 'ai', ai_resume_at = null where id = v.id;
  return jsonb_build_object('claimed', true, 'token', v_token, 'upto', v_last, 'channel', v.channel,
    'settings', to_jsonb(s) - 'test_numbers' - 'updated_by',
    'customer', jsonb_build_object('name', c.display_name, 'phone', c.wa_phone, 'wa_user_id', c.wa_user_id, 'has_account', c.user_id is not null),
    'last_wa_message_id', (select wa_message_id from public.messages where id = v_last),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('direction', h.direction, 'sender', h.sender, 'type', h.type, 'body', h.body, 'at', h.created_at) order by h.id), '[]'::jsonb)
      from (select * from public.messages where conversation_id = v.id and status <> 'failed' order by id desc limit 40) h));
end $$;

-- Simpan balasan AI sebelum dikirim. Ditolak bila admin sudah mengambil alih ketika AI masih berpikir.
create or replace function public.wa_ai_reply(p_conversation_id uuid, p_token uuid, p_upto bigint, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v public.conversations;
begin
  select * into v from public.conversations where id = p_conversation_id for update;
  if not found or v.lock_token is distinct from p_token or not v.ai_enabled then return jsonb_build_object('ok', false, 'reason', 'taken_over'); end if;
  insert into public.messages (conversation_id, direction, sender, body, status, attempts, claimed_at)
  values (v.id, 'out', 'ai', left(p_body, 8000), case when v.channel = 'playground' then 'sent' else 'sending' end, 1, now()) returning id into v_id;
  update public.messages set handled_at = now() where conversation_id = v.id and direction = 'in' and handled_at is null and id <= p_upto;
  update public.conversations set last_message_at = now(), fail_count = 0 where id = v.id;
  return jsonb_build_object('ok', true, 'message_id', v_id);
end $$;

-- Akhiri giliran. Dua kali gagal berturut-turut → percakapan diserahkan ke admin.
create or replace function public.wa_finish_turn(p_conversation_id uuid, p_token uuid, p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.conversations; v_handover boolean := false;
begin
  select * into v from public.conversations where id = p_conversation_id for update;
  if not found or v.lock_token is distinct from p_token then return jsonb_build_object('released', false, 'more', false, 'handover', false); end if;
  update public.conversations set lock_token = null, lock_until = null, fail_count = case when p_error is null then 0 else fail_count + 1 end where id = v.id;
  if p_error is not null and v.fail_count + 1 >= 2 then
    v_handover := true;
    perform public._handover(v.id, 'AI gagal menjawab: ' || left(p_error, 200), true);
  end if;
  return jsonb_build_object('released', true, 'handover', v_handover,
    'more', not v_handover and p_error is null and public._ai_block_reason(v.id) is null
      and exists (select 1 from public.messages where conversation_id = v.id and direction = 'in' and handled_at is null));
end $$;

-- Percakapan yang terlewat (proses mati di tengah jalan). Pesan lebih tua dari 30 menit tidak dijawab otomatis.
create or replace function public.wa_pending_turns(p_limit int default 5)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.id), '[]'::jsonb) from (
    select v.id from public.conversations v
    where v.channel = 'whatsapp' and (v.lock_until is null or v.lock_until < now())
      and (select max(m.created_at) from public.messages m where m.conversation_id = v.id and m.direction = 'in' and m.handled_at is null)
          between now() - interval '30 minutes' and now() - interval '45 seconds'
      and public._ai_block_reason(v.id) is null
    order by v.last_inbound_at limit least(greatest(coalesce(p_limit, 5), 1), 20)) x
$$;

-- ---------- Pengiriman ----------
create or replace function public.wa_finish_send(p_message_id bigint, p_wa_message_id text, p_error text default null, p_retry boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.messages set
    status = case when p_error is null then case when status in ('delivered', 'read') then status else 'sent' end
                  when p_retry and attempts < 3 then 'queued' else 'failed' end,
    wa_message_id = coalesce(p_wa_message_id, wa_message_id), error = left(p_error, 500)
  where id = p_message_id and direction = 'out' and status in ('sending', 'queued');
end $$;

-- Antrean kirim (konfirmasi booking, percobaan ulang). Yang macet > 5 menit ditandai gagal, bukan dikirim ulang, supaya pelanggan tidak menerima dobel.
create or replace function public.wa_claim_outbox(p_limit int default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  update public.messages set status = 'failed', error = 'Status kirim tidak diketahui (proses terhenti)'
  where direction = 'out' and status = 'sending' and claimed_at < now() - interval '5 minutes';
  with q as (
    select m.id from public.messages m where m.direction = 'out' and m.status = 'queued'
      and (m.claimed_at is null or m.claimed_at < now() - interval '1 minute' * m.attempts)
    order by m.id limit least(greatest(coalesce(p_limit, 20), 1), 50) for update skip locked
  ), u as (
    update public.messages m set status = 'sending', attempts = m.attempts + 1, claimed_at = now() from q where m.id = q.id returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'conversation_id', u.conversation_id, 'body', u.body, 'phone', c.wa_phone, 'wa_user_id', c.wa_user_id,
      'window_open', v2.last_inbound_at > now() - interval '24 hours',
      -- token QR hanya diambil saat mengirim, tidak pernah tersimpan di isi pesan
      'pass_token', case when u.body like '%{{pass_link}}%' then (select s.token from public.tickets t join public.ticket_secrets s on s.ticket_id = t.id
                     where t.booking_id = u.booking_id and t.status = 'valid' limit 1) end) order by u.id), '[]'::jsonb)
  into v from u join public.conversations v2 on v2.id = u.conversation_id join public.customers c on c.id = v2.customer_id;
  return v;
end $$;

-- ====================================================================================================
-- Alih ke admin
-- ====================================================================================================
-- p_tell_customer: kirim pesan "disambungkan ke tim" otomatis (saat AI sendiri tidak bisa menulisnya)
create or replace function public._handover(p_conversation uuid, p_reason text, p_tell_customer boolean default false)
returns void language plpgsql set search_path = '' as $$
declare v public.conversations; v_name text;
begin
  select * into v from public.conversations where id = p_conversation for update;
  update public.conversations set handler = 'human', ai_resume_at = null, needs_human = true, handover_reason = left(p_reason, 500),
    handover_at = case when needs_human then handover_at else now() end where id = v.id;
  insert into public.ai_logs (conversation_id, kind, output) values (v.id, 'handover', jsonb_build_object('reason', left(p_reason, 500)));
  if p_tell_customer and not v.needs_human then
    insert into public.messages (conversation_id, direction, sender, body, status)
    select v.id, 'out', 'system', s.handover_message, case when v.channel = 'playground' then 'sent' else 'queued' end from public.ai_settings s where s.id = 1;
  end if;
  if v.needs_human or v.channel = 'playground' then return; end if; -- admin sudah dikabari / hanya uji coba
  select coalesce(display_name, '+' || wa_phone, 'Pelanggan') into v_name from public.customers where id = v.customer_id;
  insert into public.notifications (user_id, type, title, body, link, email_status)
  select distinct s.user_id, 'wa_handover', 'Pelanggan WhatsApp butuh bantuan', v_name || ': ' || left(p_reason, 300), 'admin/operasi.html#handover', 'queued'
  from public.staff_roles s where s.role in ('admin', 'support');
end $$;

create or replace function public.ai_handover_to_admin(p_conversation_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._handover(p_conversation_id, coalesce(nullif(btrim(p_reason), ''), 'Pelanggan meminta bantuan admin'));
  return jsonb_build_object('handed_over', true);
end $$;

create or replace function public.ai_log(p jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.ai_logs (conversation_id, run_id, kind, model, tool_name, input, output, ok, error, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, latency_ms)
  values ((p ->> 'conversation_id')::uuid, (p ->> 'run_id')::uuid, p ->> 'kind', p ->> 'model', p ->> 'tool_name', p -> 'input', p -> 'output',
    coalesce((p ->> 'ok')::boolean, true), left(p ->> 'error', 1000), (p ->> 'input_tokens')::int, (p ->> 'output_tokens')::int,
    (p ->> 'cache_read_tokens')::int, (p ->> 'cache_write_tokens')::int, (p ->> 'cost_usd')::numeric, (p ->> 'latency_ms')::int)
$$;
