-- VENOVIA AI OPERATIONS — Migrasi 19: fungsi dashboard. Peran diperiksa di sini, bukan di browser.
-- admin & support: percakapan, pelanggan. admin: pengaturan AI. admin & moderator: data venue, klub, meja, harga.

create or replace function public._need_staff(p_roles public.staff_role[])
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not public.is_staff(p_roles) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- ---------- Ringkasan & laporan ----------
create or replace function public.ops_overview(p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_days int := least(greatest(coalesce(p_days, 7), 1), 92); v_today date := (now() at time zone 'Asia/Jakarta')::date; v_from timestamptz;
begin
  perform public._need_staff(array['admin', 'support', 'finance', 'moderator']::public.staff_role[]);
  v_from := (v_today - (v_days - 1))::timestamp at time zone 'Asia/Jakarta';
  return jsonb_build_object('days', v_days, 'mode', (select mode from public.ai_settings where id = 1),
    'waiting', (select count(*) from public.conversations where needs_human and channel = 'whatsapp'),
    'human_active', (select count(*) from public.conversations where handler = 'human' and channel = 'whatsapp'),
    'conversations', (select count(distinct m.conversation_id) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.direction = 'in' and m.created_at >= v_from),
    'messages_in', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.direction = 'in' and m.created_at >= v_from),
    'replies_ai', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.sender = 'ai' and m.created_at >= v_from),
    'replies_human', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.sender in ('admin', 'app') and m.created_at >= v_from),
    'failed_sends', (select count(*) from public.messages m where m.direction = 'out' and m.status = 'failed' and m.created_at >= v_from),
    'handovers', (select count(*) from public.ai_logs l join public.conversations v on v.id = l.conversation_id where v.channel = 'whatsapp' and l.kind = 'handover' and l.created_at >= v_from),
    'ai_errors', (select count(*) from public.ai_logs where kind = 'error' and created_at >= v_from),
    'ai_cost_usd', (select coalesce(sum(cost_usd), 0) from public.ai_logs where created_at >= v_from),
    'reservations', (select count(*) from public.bookings b join public.conversations v on v.id = b.conversation_id where v.channel = 'whatsapp' and b.created_at >= v_from),
    'reservations_confirmed', (select count(*) from public.bookings b join public.conversations v on v.id = b.conversation_id where v.channel = 'whatsapp' and b.confirmed_at >= v_from),
    'deposits_paid', (select coalesce(sum(b.amount_paid - b.amount_refunded), 0) from public.bookings b join public.conversations v on v.id = b.conversation_id where v.channel = 'whatsapp' and b.confirmed_at >= v_from),
    'median_reply_seconds', (select percentile_cont(0.5) within group (order by extract(epoch from (o.created_at - i.created_at))) from public.messages o
        join lateral (select created_at from public.messages m where m.conversation_id = o.conversation_id and m.direction = 'in' and m.id < o.id order by m.id desc limit 1) i on true
        where o.sender = 'ai' and o.created_at >= v_from),
    'daily', (select jsonb_agg(jsonb_build_object('date', d.day,
        'in', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.direction = 'in' and (m.created_at at time zone 'Asia/Jakarta')::date = d.day),
        'ai', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.sender = 'ai' and (m.created_at at time zone 'Asia/Jakarta')::date = d.day),
        'human', (select count(*) from public.messages m join public.conversations v on v.id = m.conversation_id where v.channel = 'whatsapp' and m.sender in ('admin', 'app') and (m.created_at at time zone 'Asia/Jakarta')::date = d.day),
        'reservations', (select count(*) from public.bookings b join public.conversations v on v.id = b.conversation_id where v.channel = 'whatsapp' and (b.created_at at time zone 'Asia/Jakarta')::date = d.day),
        'cost_usd', (select coalesce(sum(cost_usd), 0) from public.ai_logs l where (l.created_at at time zone 'Asia/Jakarta')::date = d.day)) order by d.day)
      from (select generate_series(v_today - (v_days - 1), v_today, interval '1 day')::date as day) d),
    'handover_reasons', (select coalesce(jsonb_agg(jsonb_build_object('reason', r.reason, 'n', r.n) order by r.n desc), '[]'::jsonb) from (
        select l.output ->> 'reason' reason, count(*) n from public.ai_logs l join public.conversations v on v.id = l.conversation_id
        where v.channel = 'whatsapp' and l.kind = 'handover' and l.created_at >= v_from group by 1 order by 2 desc limit 8) r));
end $$;

-- ---------- Percakapan ----------
create or replace function public.ops_conversations(p_filter text default 'all', p_q text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  return coalesce((select jsonb_agg(to_jsonb(x) - 'ord' order by x.ord) from (
    select row_number() over (order by v.needs_human desc, v.last_message_at desc) ord, v.id, v.handler, v.ai_enabled, v.ai_resume_at, v.needs_human, v.handover_reason, v.handover_at,
      v.unread_count, v.last_message_at, v.last_inbound_at, coalesce(v.last_inbound_at > now() - interval '24 hours', false) window_open,
      c.display_name name, c.wa_phone phone, c.is_blocked, (select full_name from public.profiles where id = v.assigned_to) assigned,
      (select jsonb_build_object('body', left(m.body, 120), 'sender', m.sender, 'type', m.type, 'status', m.status) from public.messages m where m.conversation_id = v.id order by m.id desc limit 1) last
    from public.conversations v join public.customers c on c.id = v.customer_id
    where v.channel = 'whatsapp'
      and case coalesce(p_filter, 'all') when 'waiting' then v.needs_human when 'human' then v.handler = 'human' when 'ai' then v.handler = 'ai' and v.ai_enabled when 'unread' then v.unread_count > 0 else true end
      and (public._q_like(p_q) is null or c.display_name ilike public._q_like(p_q) or c.wa_phone like public._q_like(public._wa_digits(p_q)))
    order by 1 limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

create or replace function public.ops_conversation(p_id uuid, p_after bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.conversations; c public.customers;
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  select * into v from public.conversations where id = p_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v.channel = 'playground' and not exists (select 1 from public.customers where id = v.customer_id and user_id = auth.uid()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.customers where id = v.customer_id;
  return jsonb_build_object(
    'conversation', jsonb_build_object('id', v.id, 'channel', v.channel, 'handler', v.handler, 'ai_enabled', v.ai_enabled, 'ai_resume_at', v.ai_resume_at, 'needs_human', v.needs_human,
      'handover_reason', v.handover_reason, 'unread_count', v.unread_count, 'window_open', coalesce(v.last_inbound_at > now() - interval '24 hours', false), 'last_inbound_at', v.last_inbound_at,
      'assigned', (select full_name from public.profiles where id = v.assigned_to), 'thinking', coalesce(v.lock_until > now(), false)),
    'customer', to_jsonb(c),
    'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (
        select id, direction, sender, type, body, status, error, created_at, (select full_name from public.profiles p where p.id = admin_id) admin_name from public.messages
        where conversation_id = v.id and (p_after is null or id > p_after) order by id desc limit 200) m), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(public._ai_booking(b.id) order by b.created_at desc) from (select id, created_at from public.bookings
        where conversation_id = v.id or (c.user_id is not null and customer_id = c.user_id) order by created_at desc limit 10) b), '[]'::jsonb));
end $$;

create or replace function public.ops_mark_read(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  update public.conversations set unread_count = 0 where id = p_id;
end $$;

-- Ambil alih dari AI (true) / kembalikan ke AI (false)
create or replace function public.ops_take_over(p_id uuid, p_take boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._need_staff(array['admin', 'support']::public.staff_role[]);
begin
  if p_take then
    update public.conversations set handler = 'human', ai_resume_at = null, needs_human = false, assigned_to = v_user, lock_token = null, lock_until = null where id = p_id;
  else
    update public.conversations set handler = 'ai', ai_enabled = true, ai_resume_at = null, needs_human = false, handover_reason = null, assigned_to = null, fail_count = 0 where id = p_id;
  end if;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  -- pesan lama dianggap selesai: AI hanya menjawab pesan baru
  update public.messages set handled_at = now() where conversation_id = p_id and direction = 'in' and handled_at is null;
  perform public.audit(case when p_take then 'wa_take_over' else 'wa_return_to_ai' end, 'conversations', p_id::text);
end $$;

create or replace function public.ops_set_ai_enabled(p_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  update public.conversations set ai_enabled = p_enabled, lock_token = case when p_enabled then lock_token end, lock_until = case when p_enabled then lock_until end where id = p_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.audit(case when p_enabled then 'wa_ai_on' else 'wa_ai_off' end, 'conversations', p_id::text);
end $$;

-- Dipanggil Edge Function whatsapp-admin dengan sesi admin: simpan pesan lalu dikirim
create or replace function public.ops_prepare_reply(p_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._need_staff(array['admin', 'support']::public.staff_role[]); v public.conversations; v_msg bigint;
begin
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 4000 then raise exception 'BODY_INVALID' using errcode = 'P0001'; end if;
  select * into v from public.conversations where id = p_id and channel = 'whatsapp' for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v.last_inbound_at is null or v.last_inbound_at < now() - interval '24 hours' then raise exception 'WINDOW_CLOSED' using errcode = 'P0001'; end if;
  insert into public.messages (conversation_id, direction, sender, body, status, attempts, claimed_at, admin_id) values (v.id, 'out', 'admin', btrim(p_body), 'sending', 1, now(), v_user) returning id into v_msg;
  update public.conversations set handler = 'human', ai_resume_at = null, needs_human = false, assigned_to = v_user, unread_count = 0, last_message_at = now(), lock_token = null, lock_until = null where id = v.id;
  update public.messages set handled_at = now() where conversation_id = v.id and direction = 'in' and handled_at is null;
  return (select jsonb_build_object('message_id', v_msg, 'phone', wa_phone, 'wa_user_id', wa_user_id) from public.customers where id = v.customer_id);
end $$;

-- ---------- Uji coba AI dari dashboard (tanpa WhatsApp) ----------
create or replace function public.ops_playground_send(p_body text, p_reset boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._need_staff(array['admin', 'support']::public.staff_role[]); v_customer uuid; v_conv uuid; v_msg bigint;
begin
  select id into v_customer from public.customers where user_id = v_user and is_test;
  if v_customer is null then
    insert into public.customers (user_id, is_test, display_name) values (v_user, true, coalesce((select nullif(full_name, '') from public.profiles where id = v_user), 'Uji coba')) returning id into v_customer;
  end if;
  insert into public.conversations (customer_id, channel) values (v_customer, 'playground') on conflict (customer_id, channel) do nothing;
  select id into v_conv from public.conversations where customer_id = v_customer and channel = 'playground' for update;
  if p_reset then
    delete from public.messages where conversation_id = v_conv;
    update public.conversations set handler = 'ai', ai_enabled = true, needs_human = false, handover_reason = null, fail_count = 0, lock_token = null, lock_until = null where id = v_conv;
  end if;
  if nullif(btrim(p_body), '') is null then return jsonb_build_object('conversation_id', v_conv); end if;
  insert into public.messages (conversation_id, direction, sender, body, status) values (v_conv, 'in', 'customer', left(btrim(p_body), 2000), 'received') returning id into v_msg;
  update public.conversations set last_message_at = now(), last_inbound_at = now() where id = v_conv;
  return jsonb_build_object('conversation_id', v_conv, 'message_id', v_msg);
end $$;

-- ---------- Aktivitas AI ----------
create or replace function public.ops_ai_logs(p_kind text default null, p_conversation uuid default null, p_only_errors boolean default false, p_before bigint default null, p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
    select l.id, l.created_at, l.conversation_id, l.run_id, l.kind, l.model, l.tool_name, l.input, l.output, l.ok, l.error, l.input_tokens, l.output_tokens, l.cache_read_tokens, l.cost_usd, l.latency_ms,
      c.display_name customer, v.channel
    from public.ai_logs l left join public.conversations v on v.id = l.conversation_id left join public.customers c on c.id = v.customer_id
    where (p_kind is null or l.kind = p_kind) and (p_conversation is null or l.conversation_id = p_conversation) and (not coalesce(p_only_errors, false) or not l.ok)
      and (p_before is null or l.id < p_before)
    order by l.id desc limit least(greatest(coalesce(p_limit, 100), 1), 200)) x), '[]'::jsonb);
end $$;

-- ---------- Pelanggan WhatsApp ----------
create or replace function public.ops_customers(p_q text default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.last_seen_at desc) from (
    select c.id, c.display_name, c.wa_phone, c.notes, c.is_blocked, c.first_seen_at, c.last_seen_at, v.id conversation_id,
      (select count(*) from public.bookings b where b.customer_id = c.user_id)::int bookings,
      (select coalesce(sum(b.amount_paid - b.amount_refunded), 0) from public.bookings b where b.customer_id = c.user_id)::bigint spent
    from public.customers c left join public.conversations v on v.customer_id = c.id and v.channel = 'whatsapp'
    where not c.is_test and (public._q_like(p_q) is null or c.display_name ilike public._q_like(p_q) or c.wa_phone like public._q_like(public._wa_digits(p_q)))
    order by c.last_seen_at desc limit least(greatest(coalesce(p_limit, 100), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

create or replace function public.ops_update_customer(p_id uuid, p_notes text, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  update public.customers set notes = nullif(btrim(p_notes), ''), is_blocked = coalesce(p_blocked, false) where id = p_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.audit('update_customer', 'customers', p_id::text, jsonb_build_object('blocked', p_blocked));
end $$;

-- ---------- Venue, klub, meja & harga ----------
create or replace function public.ops_listing(p_kind text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'moderator', 'support']::public.staff_role[]);
  if p_kind = 'club' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'type', c.type, 'city', ci.name, 'area', c.area, 'address', c.address, 'description', c.description,
        'dress_code', c.dress_code, 'min_age', c.min_age, 'hold_minutes', c.hold_minutes, 'cancellation_policy', c.cancellation_policy, 'status', c.status, 'is_demo', c.is_demo,
        'tables', (select count(*) from public.club_tables t where t.club_id = c.id and t.is_active),
        'next_session', (select min(s.session_date) from public.club_sessions s where s.club_id = c.id and s.status = 'open' and s.ends_at > now())) order by c.name)
      from public.clubs c join public.cities ci on ci.id = c.city_id), '[]'::jsonb);
  elsif p_kind = 'venue' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'slug', v.slug, 'name', v.name, 'category', v.category, 'city', ci.name, 'area', v.area, 'address', v.address, 'description', v.description,
        'cancellation_policy', v.cancellation_policy, 'response_time', v.response_time, 'status', v.status, 'is_demo', v.is_demo, 'price_from', v.price_from,
        'spaces', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'capacity_seated', s.capacity_seated, 'capacity_standing', s.capacity_standing, 'price_per_hour', s.price_per_hour,
            'price_per_day', s.price_per_day, 'min_hours', s.min_hours, 'deposit_pct', s.deposit_pct, 'is_active', s.is_active) order by s.name), '[]'::jsonb) from public.venue_spaces s where s.venue_id = v.id)) order by v.name)
      from public.venues v join public.cities ci on ci.id = v.city_id), '[]'::jsonb);
  end if;
  raise exception 'KIND_INVALID' using errcode = 'P0001';
end $$;

create or replace function public.ops_club_tables(p_club_id uuid, p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.club_sessions;
begin
  perform public._need_staff(array['admin', 'moderator', 'support']::public.staff_role[]);
  select * into s from public.club_sessions where club_id = p_club_id and session_date = p_date order by starts_at limit 1;
  return jsonb_build_object('session', case when s.id is not null then jsonb_build_object('id', s.id, 'status', s.status, 'multiplier', s.min_spend_multiplier, 'starts_at', s.starts_at, 'ends_at', s.ends_at) end,
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'category', t.category, 'capacity', t.capacity, 'min_spend', t.min_spend, 'deposit_amount', t.deposit_amount, 'is_active', t.is_active,
        'blocked', s.id is not null and exists (select 1 from public.club_table_blocks k where k.table_id = t.id and k.session_id = s.id),
        'status', case when s.id is not null then (select a.status from public.get_table_availability(s.id) a where a.table_id = t.id) end,
        'booking', (select b.reference from public.inventory_holds h join public.bookings b on b.id = h.booking_id where h.kind = 'table' and h.table_id = t.id and h.session_id = s.id and h.state in ('active', 'converted')
                    and (h.state = 'converted' or h.expires_at > now()) limit 1)) order by t.code)
      from public.club_tables t where t.club_id = p_club_id), '[]'::jsonb));
end $$;

-- Ubah data / harga. Hanya kolom di daftar ini, dan perubahan lama → baru tercatat di log audit.
create or replace function public.ops_update(p_kind text, p_id uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_table text; v_cols text[]; v_old jsonb; v_set text; v_bad text; v_patch jsonb;
begin
  perform public._need_staff(array['admin', 'moderator']::public.staff_role[]);
  case p_kind
    when 'club' then v_table := 'clubs'; v_cols := array['name', 'area', 'address', 'description', 'dress_code', 'min_age', 'hold_minutes', 'cancellation_policy'];
    when 'table' then v_table := 'club_tables'; v_cols := array['capacity', 'min_spend', 'deposit_amount', 'is_active'];
    when 'venue' then v_table := 'venues'; v_cols := array['name', 'area', 'address', 'description', 'cancellation_policy', 'response_time'];
    when 'space' then v_table := 'venue_spaces'; v_cols := array['name', 'capacity_seated', 'capacity_standing', 'price_per_hour', 'price_per_day', 'min_hours', 'deposit_pct', 'is_active'];
    else raise exception 'KIND_INVALID' using errcode = 'P0001';
  end case;
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'::jsonb then raise exception 'PATCH_INVALID' using errcode = 'P0001'; end if;
  select k into v_bad from jsonb_object_keys(p_patch) k where k <> all (v_cols) limit 1;
  if v_bad is not null then raise exception 'FIELD_NOT_ALLOWED: %', v_bad using errcode = 'P0001'; end if;
  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_table) into v_old using p_id;
  if v_old is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select string_agg(format('%I = r.%I', k, k), ', ') into v_set from jsonb_object_keys(p_patch) k;
  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2', v_table, v_set, v_table) using p_patch, p_id;
  if p_kind = 'space' then
    update public.venues v set price_from = coalesce((select min(least(s.price_per_hour, s.price_per_day)) from public.venue_spaces s where s.venue_id = v.id and s.is_active), v.price_from)
    where v.id = (v_old ->> 'venue_id')::uuid;
  end if;
  select jsonb_object_agg(k, jsonb_build_object('from', v_old -> k, 'to', p_patch -> k)) into v_patch from jsonb_object_keys(p_patch) k where v_old -> k is distinct from p_patch -> k;
  perform public.audit('ops_update', v_table, p_id::text, v_patch);
end $$;

-- Tutup / buka meja untuk satu malam
create or replace function public.ops_block_table(p_table_id uuid, p_session_id uuid, p_block boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'moderator', 'support']::public.staff_role[]);
  if not exists (select 1 from public.club_tables t join public.club_sessions s on s.club_id = t.club_id where t.id = p_table_id and s.id = p_session_id) then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_block then
    if exists (select 1 from public.inventory_holds h where h.kind = 'table' and h.table_id = p_table_id and h.session_id = p_session_id and h.state in ('active', 'converted') and (h.state = 'converted' or h.expires_at > now())) then
      raise exception 'TABLE_HAS_BOOKING' using errcode = 'P0001';
    end if;
    insert into public.club_table_blocks (table_id, session_id, reason) values (p_table_id, p_session_id, left(p_reason, 200)) on conflict do nothing;
  else delete from public.club_table_blocks where table_id = p_table_id and session_id = p_session_id; end if;
  perform public.audit(case when p_block then 'block_table' else 'unblock_table' end, 'club_tables', p_table_id::text, jsonb_build_object('session_id', p_session_id, 'reason', p_reason));
end $$;

-- ---------- Reservasi & pembayaran ----------
create or replace function public.ops_reservations(p_source text default 'all', p_status text default null, p_q text default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support', 'finance']::public.staff_role[]);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select b.id, b.reference, b.pillar, b.status, b.created_at, b.starts_at, b.guest_count, b.contact_name, b.contact_phone, b.min_spend, b.amount_due_now, b.amount_paid, b.amount_refunded, b.hold_expires_at,
      coalesce(v.name, c.name, e.title) place, coalesce(v.is_demo, c.is_demo, e.is_demo) is_demo, (select string_agg(i.description, ', ') from public.booking_items i where i.booking_id = b.id) items,
      case cv.channel when 'whatsapp' then 'whatsapp' when 'playground' then 'test' else 'website' end source, b.conversation_id,
      (select jsonb_agg(jsonb_build_object('status', p.status, 'provider', p.provider, 'method', p.method, 'amount', p.amount, 'external_id', p.external_id, 'created_at', p.created_at, 'paid_at', p.paid_at, 'expires_at', p.expires_at) order by p.created_at desc) from public.payments p where p.booking_id = b.id) payments
    from public.bookings b left join public.conversations cv on cv.id = b.conversation_id
      left join public.venues v on v.id = b.venue_id left join public.clubs c on c.id = b.club_id left join public.events e on e.id = b.event_id
    where (p_status is null or b.status::text = p_status)
      and case coalesce(p_source, 'all') when 'whatsapp' then cv.channel = 'whatsapp' when 'website' then b.conversation_id is null when 'test' then cv.channel = 'playground' else true end
      and (public._q_like(p_q) is null or b.reference ilike public._q_like(p_q) or b.contact_name ilike public._q_like(p_q) or b.contact_phone like public._q_like(p_q))
    order by b.created_at desc limit least(greatest(coalesce(p_limit, 100), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

-- Perpanjang waktu tahan (mis. admin sedang membantu pembayaran). Maks. 24 jam dari sekarang; pesanan yang sudah lepas tidak bisa dihidupkan.
create or replace function public.ops_extend_hold(p_booking_id uuid, p_minutes int)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare b public.bookings; v_until timestamptz;
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  if p_minutes is null or p_minutes not between 5 and 1440 then raise exception 'MINUTES_INVALID' using errcode = 'P0001'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.status not in ('held', 'awaiting_payment') or b.hold_expires_at <= now() then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  v_until := greatest(b.hold_expires_at, now() + make_interval(mins => p_minutes));
  update public.bookings set hold_expires_at = v_until where id = b.id;
  update public.inventory_holds set expires_at = v_until where booking_id = b.id and state = 'active';
  perform public.audit('extend_hold', 'bookings', b.id::text, jsonb_build_object('until', v_until));
  return v_until;
end $$;

-- ---------- Pengaturan AI ----------
create or replace function public.ops_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_staff(array['admin', 'support']::public.staff_role[]);
  return (select to_jsonb(s) || jsonb_build_object('updated_by_name', (select full_name from public.profiles where id = s.updated_by), 'simulator', public._simulator_enabled()) from public.ai_settings s where id = 1);
end $$;

create or replace function public.ops_save_settings(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._need_staff(array['admin']::public.staff_role[]); v_numbers text[]; v_old text;
begin
  select coalesce(array_agg(distinct d), '{}') into v_numbers from (select public._wa_digits(x) d from jsonb_array_elements_text(coalesce(p -> 'test_numbers', '[]'::jsonb)) x) z where d is not null;
  if exists (select 1 from unnest(v_numbers) n where n !~ '^[0-9]{8,15}$') then raise exception 'NUMBER_INVALID' using errcode = 'P0001'; end if;
  select mode into v_old from public.ai_settings where id = 1;
  update public.ai_settings set mode = p ->> 'mode', test_numbers = v_numbers, model = p ->> 'model', effort = p ->> 'effort', assistant_name = btrim(p ->> 'assistant_name'),
    business_info = coalesce(p ->> 'business_info', ''), handover_message = btrim(p ->> 'handover_message'), app_reply_pause_minutes = (p ->> 'app_reply_pause_minutes')::int,
    max_replies_per_hour = (p ->> 'max_replies_per_hour')::int, max_replies_per_day = (p ->> 'max_replies_per_day')::int, updated_by = v_user, updated_at = now() where id = 1;
  perform public.audit('ai_settings', 'ai_settings', '1', jsonb_build_object('mode_from', v_old, 'mode_to', p ->> 'mode', 'model', p ->> 'model'));
end $$;

do $$ declare f text; begin
  foreach f in array array['ops_overview(int)', 'ops_conversations(text,text,int,int)', 'ops_conversation(uuid,bigint)', 'ops_mark_read(uuid)', 'ops_take_over(uuid,boolean)', 'ops_set_ai_enabled(uuid,boolean)',
    'ops_prepare_reply(uuid,text)', 'ops_playground_send(text,boolean)', 'ops_ai_logs(text,uuid,boolean,bigint,int)', 'ops_customers(text,int,int)', 'ops_update_customer(uuid,text,boolean)', 'ops_listing(text)',
    'ops_club_tables(uuid,date)', 'ops_update(text,uuid,jsonb)', 'ops_block_table(uuid,uuid,boolean,text)', 'ops_reservations(text,text,text,int,int)', 'ops_extend_hold(uuid,int)', 'ops_settings()', 'ops_save_settings(jsonb)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
  execute 'revoke execute on function public._need_staff(public.staff_role[]) from public, anon, authenticated';
end $$;
