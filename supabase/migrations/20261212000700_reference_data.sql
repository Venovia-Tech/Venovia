-- VENOVIA — Migrasi 7: data referensi produksi (bukan data contoh)

insert into public.cities (id, name, province, sort) values
  ('jakarta', 'Jakarta', 'DKI Jakarta', 1),
  ('bali', 'Bali', 'Bali', 2),
  ('bandung', 'Bandung', 'Jawa Barat', 3),
  ('surabaya', 'Surabaya', 'Jawa Timur', 4),
  ('yogyakarta', 'Yogyakarta', 'DI Yogyakarta', 5),
  ('medan', 'Medan', 'Sumatera Utara', 6),
  ('tangerang', 'Tangerang', 'Banten', 7)
on conflict (id) do nothing;

-- Aturan komisi yang sudah diputuskan (2026-12-02). Komisi tiket acara belum diputuskan → sengaja tidak ada aturan.
insert into public.commission_rules (pillar, basis, rate_bps, cap_amount, note) values
  ('table_reservation', 'deposit', 1000, null, '10% dari deposit meja, diakui saat tamu check-in'),
  ('venue_rental', 'booking_total', 500, 5000000, '5% dari nilai sewa, maks. Rp5 jt per acara, diakui saat acara terlaksana');
