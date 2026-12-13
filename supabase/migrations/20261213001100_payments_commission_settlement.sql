-- M4: pembayaran (Xendit + simulator khusus staging), komisi dinamis, refund, settlement mitra, rekonsiliasi.
-- Keputusan bisnis (13 Des 2026): tiket 5% dari harga tiket terjual; meja 10% dari deposit yang benar-benar dibayar
-- (BUKAN min. spend); sewa venue tetap 5% maks. Rp5 jt (aturan lama). Semua bisa diubah admin, per mitra, dengan tanggal berlaku.

-- ---------- Pengaturan aplikasi (hanya admin/server) ----------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy app_settings_staff_read on public.app_settings for select using (public.is_staff());
revoke insert, update, delete on public.app_settings from anon, authenticated;

-- Simulator pembayaran hanya bila diaktifkan eksplisit (file khusus staging). Default: mati.
create or replace function public._simulator_enabled()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'payments.simulator_enabled'), false)
$$;

alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments add constraint payments_provider_check check (provider in ('xendit', 'manual', 'simulator'));

-- ---------- prepare_payment dengan pilihan provider ----------
drop function if exists public.prepare_payment(uuid);
create or replace function public.prepare_payment(p_booking_id uuid, p_provider text default 'xendit')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); b public.bookings; v_amount bigint; v_kind text; p public.payments;
begin
  if p_provider not in ('xendit', 'simulator') then raise exception 'PROVIDER_INVALID' using errcode = 'P0001'; end if;
  if p_provider = 'simulator' and not public._simulator_enabled() then raise exception 'PROVIDER_DISABLED' using errcode = 'P0001'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.customer_id <> v_user then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if b.status = 'confirmed' and b.pillar = 'venue_rental' and b.amount_paid < b.subtotal then
    v_amount := b.subtotal - b.amount_paid; v_kind := 'balance';
  elsif b.status in ('held', 'awaiting_payment') and b.hold_expires_at > now() then
    v_amount := b.amount_due_now - b.amount_paid;
    v_kind := case when b.amount_due_now < b.subtotal or b.pillar = 'table_reservation' then 'deposit' else 'full' end;
  else
    raise exception 'NOT_PAYABLE' using errcode = 'P0001';
  end if;
  if v_amount <= 0 then raise exception 'NOTHING_TO_PAY' using errcode = 'P0001'; end if;
  select * into p from public.payments where booking_id = b.id and status = 'pending' and kind = v_kind and amount = v_amount
    and provider = p_provider and (expires_at is null or expires_at > now())
    order by created_at desc limit 1;
  if not found then
    insert into public.payments (booking_id, provider, external_id, kind, amount, expires_at)
    values (b.id, p_provider, b.reference || '-' || v_kind || '-' || substr(md5(extensions.gen_random_bytes(8)::text), 1, 6),
            v_kind, v_amount, coalesce(b.hold_expires_at, now() + interval '24 hours'))
    returning * into p;
  end if;
  if b.status = 'held' then
    update public.bookings set status = 'awaiting_payment' where id = b.id;
    perform public._log_status(b.id, 'held', 'awaiting_payment', 'Menunggu pembayaran');
  end if;
  return jsonb_build_object('payment_id', p.id, 'external_id', p.external_id, 'amount', p.amount, 'kind', p.kind, 'provider', p.provider,
    'expires_at', p.expires_at, 'checkout_url', p.checkout_url, 'reference', b.reference, 'customer_id', b.customer_id,
    'description', 'VENOVIA ' || b.reference || case v_kind when 'deposit' then ' (deposit)' when 'balance' then ' (pelunasan)' else '' end);
end $$;

-- Pembayaran kedaluwarsa tanpa booking (mis. pelunasan venue yang tidak dibayar)
create or replace function public.expire_stale_payments()
returns int language sql security definer set search_path = '' as $$
  with x as (update public.payments set status = 'expired', updated_at = now()
             where status = 'pending' and expires_at is not null and expires_at < now() - interval '5 minutes' returning 1)
  select count(*)::int from x
$$;

-- ---------- Komisi ----------
alter table public.commission_rules drop constraint if exists commission_rules_basis_check;
alter table public.commission_rules add constraint commission_rules_basis_check
  check (basis in ('deposit', 'min_spend', 'booking_total', 'ticket_total'));

-- Aturan awal tiket acara: 5% dari total harga tiket (hanya jika belum ada aturan umum tiket)
insert into public.commission_rules (pillar, basis, rate_bps, cap_amount, note)
select 'event_ticket', 'ticket_total', 500, null, '5% dari harga tiket terjual (keputusan 13 Des 2026), diakui saat check-in'
where not exists (select 1 from public.commission_rules where pillar = 'event_ticket' and partner_id is null);

-- Basis "deposit" = deposit yang BENAR-BENAR dibayar. Min. spend tidak pernah dipakai kecuali admin sengaja memilihnya.
create or replace function public._create_commission(p_booking uuid)
returns void language plpgsql set search_path = '' as $$
declare b public.bookings; r public.commission_rules; v_base bigint; v_amt bigint;
begin
  select * into b from public.bookings where id = p_booking;
  select * into r from public.commission_rules c
  where c.pillar = b.pillar and (c.partner_id = b.partner_id or c.partner_id is null)
    and c.active_from <= coalesce(b.created_at, now()) and (c.active_until is null or c.active_until > coalesce(b.created_at, now()))
  order by (c.partner_id is null), c.active_from desc limit 1;
  if not found then return; end if;
  v_base := case r.basis
    when 'deposit' then least(b.amount_due_now, b.amount_paid)
    when 'min_spend' then coalesce(b.min_spend, 0)
    when 'ticket_total' then (select coalesce(sum(amount), 0) from public.booking_items where booking_id = b.id and item_type in ('ticket_ga', 'ticket_seat'))
    else b.subtotal end;
  v_amt := (v_base * r.rate_bps) / 10000;
  if r.cap_amount is not null then v_amt := least(v_amt, r.cap_amount); end if;
  insert into public.commissions (booking_id, partner_id, pillar, rule_id, base_amount, rate_bps, cap_amount, amount)
  values (b.id, b.partner_id, b.pillar, r.id, v_base, r.rate_bps, r.cap_amount, v_amt)
  on conflict (booking_id) do nothing;
end $$;

-- Riwayat penyesuaian komisi per transaksi (tidak bisa diubah/dihapus)
create table public.commission_adjustments (
  id bigint generated always as identity primary key,
  commission_id uuid not null references public.commissions (id) on delete restrict,
  old_rate_bps int not null, new_rate_bps int not null,
  old_amount bigint not null, new_amount bigint not null,
  reason text not null check (char_length(reason) between 5 and 500),
  adjusted_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);
alter table public.commission_adjustments enable row level security;
create policy commission_adjustments_read on public.commission_adjustments for select using (
  public.is_staff(array['admin', 'finance']::public.staff_role[])
  or exists (select 1 from public.commissions c where c.id = commission_id and public.is_partner_member(c.partner_id)));
revoke insert, update, delete on public.commission_adjustments from anon, authenticated;

-- Admin/finance: buat aturan baru. Aturan lama ditutup pada tanggal mulai aturan baru (riwayat tetap tersimpan).
create or replace function public.admin_set_commission_rule(
  p_pillar public.pillar, p_partner_id uuid, p_basis text, p_rate_bps int, p_cap_amount bigint,
  p_active_from timestamptz default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_from timestamptz := coalesce(p_active_from, now()); v_id uuid;
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 5000 then raise exception 'RATE_INVALID' using errcode = 'P0001', hint = '0–50%'; end if;
  if p_basis not in ('deposit', 'min_spend', 'booking_total', 'ticket_total') then raise exception 'BASIS_INVALID' using errcode = 'P0001'; end if;
  if v_from < now() - interval '1 minute' then raise exception 'BACKDATE_NOT_ALLOWED' using errcode = 'P0001', hint = 'Aturan tidak boleh berlaku surut'; end if;
  if p_partner_id is not null and not exists (select 1 from public.partners where id = p_partner_id) then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform set_config('venovia.trusted', 'on', true);
  update public.commission_rules set active_until = v_from
  where pillar = p_pillar and partner_id is not distinct from p_partner_id and active_from <= v_from
    and (active_until is null or active_until > v_from);
  -- aturan terjadwal di masa depan yang tertimpa ikut ditutup
  update public.commission_rules set active_until = active_from
  where pillar = p_pillar and partner_id is not distinct from p_partner_id and active_from > v_from and active_until is distinct from active_from;
  insert into public.commission_rules (pillar, partner_id, basis, rate_bps, cap_amount, active_from, note, created_by)
  values (p_pillar, p_partner_id, p_basis, p_rate_bps, p_cap_amount, v_from, p_note, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Admin/finance: ubah komisi satu transaksi (mis. kesepakatan khusus). Tercatat di commission_adjustments.
create or replace function public.admin_override_commission(p_booking_id uuid, p_rate_bps int, p_cap_amount bigint, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.commissions; v_amt bigint;
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 5000 then raise exception 'RATE_INVALID' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_reason, '')) < 5 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  select * into c from public.commissions where booking_id = p_booking_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if c.payout_id is not null or c.status = 'void' then raise exception 'COMMISSION_LOCKED' using errcode = 'P0001', hint = 'Sudah masuk settlement atau batal'; end if;
  v_amt := (c.base_amount * p_rate_bps) / 10000;
  if p_cap_amount is not null then v_amt := least(v_amt, p_cap_amount); end if;
  insert into public.commission_adjustments (commission_id, old_rate_bps, new_rate_bps, old_amount, new_amount, reason, adjusted_by)
  values (c.id, c.rate_bps, p_rate_bps, c.amount, v_amt, p_reason, auth.uid());
  update public.commissions set rate_bps = p_rate_bps, cap_amount = p_cap_amount, amount = v_amt where id = c.id;
  perform public.audit('commission_override', 'commissions', c.id::text, jsonb_build_object('old', c.amount, 'new', v_amt, 'reason', p_reason));
  return jsonb_build_object('commission_id', c.id, 'amount', v_amt, 'rate_bps', p_rate_bps);
end $$;

-- ---------- Refund ----------
alter table public.refunds add column if not exists updated_at timestamptz not null default now();
-- Admin/finance memutuskan permintaan refund (jumlah bisa disesuaikan kebijakan pembatalan)
create or replace function public.admin_decide_refund(p_refund_id uuid, p_approve boolean, p_amount bigint default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.refunds; b public.bookings;
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'requested' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  select * into b from public.bookings where id = r.booking_id;
  if p_approve and p_amount is not null and (p_amount <= 0 or p_amount > b.amount_paid - b.amount_refunded) then
    raise exception 'AMOUNT_INVALID' using errcode = 'P0001';
  end if;
  update public.refunds set status = case when p_approve then 'approved' else 'rejected' end,
    amount = coalesce(case when p_approve then p_amount end, amount), decided_by = auth.uid(), decision_note = p_note, updated_at = now()
  where id = r.id returning * into r;
  perform public._notify(b.customer_id, case when p_approve then 'refund_approved' else 'refund_rejected' end,
    case when p_approve then 'Refund disetujui' else 'Refund ditolak' end,
    'Refund pesanan ' || b.reference || case when p_approve then ' disetujui dan sedang diproses.' else ' ditolak. ' || coalesce(p_note, '') end, 'saya/#refund', b.id);
  return to_jsonb(r);
end $$;

-- Server (Edge Function / bagian keuangan) mencatat hasil pengembalian dana. Hanya service role.
create or replace function public.record_refund_result(p_refund_id uuid, p_status text, p_provider_ref text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.refunds; b public.bookings;
begin
  if p_status not in ('processing', 'completed', 'failed') then raise exception 'STATUS_INVALID' using errcode = 'P0001'; end if;
  select * into r from public.refunds where id = p_refund_id for update;
  if not found then return 'unknown_refund'; end if;
  if r.status = 'completed' then return 'already_completed'; end if;
  if r.status not in ('approved', 'processing', 'failed') then return 'not_approved'; end if;
  update public.refunds set status = p_status, provider_ref = coalesce(p_provider_ref, provider_ref), updated_at = now() where id = r.id;
  if p_status = 'completed' then
    update public.bookings set amount_refunded = amount_refunded + r.amount where id = r.booking_id returning * into b;
    update public.payments set status = case when b.amount_refunded >= b.amount_paid then 'refunded' else 'partially_refunded' end::public.payment_status
      where booking_id = b.id and status in ('paid', 'partially_refunded');
    if b.amount_refunded >= b.amount_paid and b.status = 'cancelled' then
      update public.bookings set status = 'refunded' where id = b.id;
      perform public._log_status(b.id, 'cancelled', 'refunded', 'Dana dikembalikan');
    end if;
    -- komisi atas uang yang dikembalikan penuh dibatalkan (bila belum disettle)
    if b.amount_refunded >= b.amount_paid then
      update public.commissions set status = 'void' where booking_id = b.id and payout_id is null;
    end if;
    perform public._notify(b.customer_id, 'refund_completed', 'Dana sudah dikembalikan',
      'Refund pesanan ' || b.reference || ' sebesar Rp' || r.amount || ' sudah diproses.', 'saya/#refund', b.id);
  end if;
  return p_status;
end $$;

-- ---------- Settlement mitra ----------
-- Membuat draf settlement per mitra untuk periode tertentu (tanggal WIB). Satu booking hanya sekali masuk settlement.
create or replace function public.admin_generate_payouts(p_start date, p_end date)
returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; r record; v_id uuid;
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_end < p_start or p_end - p_start > 62 then raise exception 'PERIOD_INVALID' using errcode = 'P0001'; end if;
  for r in
    with eligible as (
      select b.id booking_id, b.partner_id, (b.amount_paid - b.amount_refunded) gross, coalesce(c.amount, 0) commission
      from public.bookings b
      left join public.commissions c on c.booking_id = b.id
      where b.amount_paid - b.amount_refunded > 0
        and b.status in ('confirmed', 'completed')
        and not exists (select 1 from public.payout_items pi where pi.booking_id = b.id)
        and coalesce(c.status, 'earned') <> 'void'
        and ((c.status = 'earned' and (c.earned_at at time zone 'Asia/Jakarta')::date between p_start and p_end)
          or (c.id is null and b.status = 'completed' and (b.completed_at at time zone 'Asia/Jakarta')::date between p_start and p_end)))
    select partner_id, array_agg(booking_id) ids, sum(gross)::bigint gross, sum(commission)::bigint commission
    from eligible group by partner_id
  loop
    insert into public.payouts (partner_id, period_start, period_end, gross_amount, commission_amount, net_amount)
    values (r.partner_id, p_start, p_end, r.gross, r.commission, r.gross - r.commission)
    on conflict (partner_id, period_start, period_end) do nothing
    returning id into v_id;
    if v_id is null then continue; end if;
    insert into public.payout_items (payout_id, booking_id, gross_amount, commission_amount)
    select v_id, b.id, b.amount_paid - b.amount_refunded, coalesce(c.amount, 0)
    from public.bookings b left join public.commissions c on c.booking_id = b.id where b.id = any (r.ids);
    update public.commissions set payout_id = v_id where booking_id = any (r.ids);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.admin_update_payout(p_payout_id uuid, p_status text, p_provider_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.payouts;
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into p from public.payouts where id = p_payout_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not ((p.status = 'draft' and p_status in ('approved')) or (p.status = 'approved' and p_status in ('processing', 'paid'))
       or (p.status = 'processing' and p_status in ('paid', 'failed')) or (p.status = 'failed' and p_status in ('processing'))) then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001', hint = p.status || ' → ' || p_status;
  end if;
  update public.payouts set status = p_status, provider_ref = coalesce(p_provider_ref, provider_ref),
    approved_by = case when p_status = 'approved' then auth.uid() else approved_by end,
    paid_at = case when p_status = 'paid' then now() else paid_at end
  where id = p.id returning * into p;
  perform public._notify_partner(p.partner_id, 'payout_' || p_status, 'Settlement ' || case p_status when 'paid' then 'dibayar' when 'approved' then 'disetujui' when 'failed' then 'gagal' else 'diproses' end,
    'Settlement periode ' || p.period_start || ' s/d ' || p.period_end || ': Rp' || p.net_amount, null);
  return to_jsonb(p);
end $$;

-- ---------- Rekonsiliasi (admin/finance) ----------
create or replace function public.admin_reconciliation(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'finance']::public.staff_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'paid_total', (select coalesce(sum(amount), 0) from public.payments where status in ('paid', 'refunded', 'partially_refunded') and paid_at between p_from and p_to),
    'paid_count', (select count(*) from public.payments where status in ('paid', 'refunded', 'partially_refunded') and paid_at between p_from and p_to),
    'refunded_total', (select coalesce(sum(amount), 0) from public.refunds where status = 'completed' and updated_at between p_from and p_to),
    -- booking yang jumlah dibayarnya tidak sama dengan total pembayaran lunasnya
    'booking_mismatches', coalesce((select jsonb_agg(x) from (
        select b.reference, b.amount_paid, coalesce(sum(p.amount) filter (where p.status in ('paid', 'refunded', 'partially_refunded')), 0) payments_sum
        from public.bookings b left join public.payments p on p.booking_id = b.id
        where b.created_at between p_from and p_to
        group by b.id having b.amount_paid <> coalesce(sum(p.amount) filter (where p.status in ('paid', 'refunded', 'partially_refunded')), 0)
        limit 200) x), '[]'::jsonb),
    'rejected_events', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'external_id', payment_external_id, 'result', process_result, 'received_at', received_at))
        from (select * from public.payment_events where received_at between p_from and p_to
              and (not signature_valid or process_result in ('amount_mismatch', 'unknown_payment', 'late_payment_refund')) order by received_at desc limit 200) e), '[]'::jsonb),
    'refunds_pending', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'amount', r.amount, 'since', r.created_at))
        from public.refunds r where r.status in ('requested', 'approved', 'processing', 'failed')), '[]'::jsonb));
end $$;

-- ---------- Laporan komisi ----------
create or replace function public.commission_report(p_from timestamptz, p_to timestamptz, p_partner_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_staff(array['admin', 'finance']::public.staff_role[]) or (p_partner_id is not null and public.is_partner_member(p_partner_id))) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x order by x.pillar) from (
    select c.pillar, count(*)::int bookings, sum(c.base_amount)::bigint base_total,
      sum(c.amount) filter (where c.status = 'earned')::bigint earned, sum(c.amount) filter (where c.status = 'pending')::bigint pending,
      sum(c.amount) filter (where c.status = 'void')::bigint voided, count(*) filter (where c.payout_id is not null)::int settled
    from public.commissions c
    where c.created_at between p_from and p_to and (p_partner_id is null or c.partner_id = p_partner_id)
    group by c.pillar) x), '[]'::jsonb);
end $$;

-- ---------- Hak akses ----------
revoke execute on function public._simulator_enabled(), public.prepare_payment(uuid, text), public.expire_stale_payments(),
  public.admin_set_commission_rule(public.pillar, uuid, text, int, bigint, timestamptz, text), public.admin_override_commission(uuid, int, bigint, text),
  public.admin_decide_refund(uuid, boolean, bigint, text), public.record_refund_result(uuid, text, text),
  public.admin_generate_payouts(date, date), public.admin_update_payout(uuid, text, text),
  public.admin_reconciliation(timestamptz, timestamptz), public.commission_report(timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.prepare_payment(uuid, text),
  public.admin_set_commission_rule(public.pillar, uuid, text, int, bigint, timestamptz, text), public.admin_override_commission(uuid, int, bigint, text),
  public.admin_decide_refund(uuid, boolean, bigint, text), public.admin_generate_payouts(date, date), public.admin_update_payout(uuid, text, text),
  public.admin_reconciliation(timestamptz, timestamptz), public.commission_report(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public._simulator_enabled(), public.prepare_payment(uuid, text), public.expire_stale_payments(),
  public.record_refund_result(uuid, text, text), public.admin_set_commission_rule(public.pillar, uuid, text, int, bigint, timestamptz, text),
  public.admin_override_commission(uuid, int, bigint, text), public.admin_decide_refund(uuid, boolean, bigint, text),
  public.admin_generate_payouts(date, date), public.admin_update_payout(uuid, text, text),
  public.admin_reconciliation(timestamptz, timestamptz), public.commission_report(timestamptz, timestamptz, uuid) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('venovia-expire-payments', '*/5 * * * *', 'select public.expire_stale_payments()');
  end if;
end $$;
