-- VENOVIA — Migrasi 8: tugas terjadwal (pg_cron di Supabase)
-- Jika pg_cron tidak tersedia (mis. PostgreSQL lokal untuk uji), migrasi ini dilewati dengan aman.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- Lepas hold yang kedaluwarsa setiap menit
    perform cron.schedule('venovia-expire-holds', '* * * * *', 'select public.expire_stale_bookings()');
    -- Tandai selesai booking meja/tiket yang sudah lewat, setiap jam
    perform cron.schedule('venovia-auto-complete', '15 * * * *', 'select public.auto_complete_bookings()');
  else
    raise notice 'pg_cron tidak tersedia: jadwalkan expire_stale_bookings() & auto_complete_bookings() secara manual';
  end if;
end $$;
