-- DIBANGKITKAN OTOMATIS oleh supabase/dev/build-seed.mjs — JANGAN diedit manual.
-- DATA CONTOH (fiktif) untuk pengembangan. JANGAN dijalankan di database produksi yang berisi data nyata.
-- Tanggal sesi & acara dihitung relatif terhadap hari ini saat seed dijalankan (sesi & acara).
begin;
set local venovia.trusted = 'on';
create or replace function pg_temp.gen_seats(p_event uuid, p_secs jsonb, p_stage jsonb, p_cats jsonb) returns void language plpgsql as $f$
declare sec jsonb; r int; c int; rows int; cols int; gap numeric := 1.55; w numeric; h numeric; rad numeric; lx numeric; ly numeric;
  dx numeric; dy numeric; horiz boolean; ri int; lbl text; num int;
begin
  for sec in select * from jsonb_array_elements(p_secs) loop
    rows := (sec->>'rows')::int; cols := (sec->>'cols')::int;
    w := (cols - 1) * gap; h := (rows - 1) * gap; rad := radians((sec->>'rot')::numeric);
    dx := (p_stage->>'x')::numeric - (sec->>'x')::numeric; dy := (p_stage->>'y')::numeric - (sec->>'y')::numeric;
    horiz := abs(dx) > abs(dy);
    for r in 0..rows - 1 loop for c in 0..cols - 1 loop
      lx := c * gap - w / 2; ly := r * gap - h / 2;
      if (p_stage->>'pitch')::boolean then
        if horiz then ri := case when dx > 0 then cols - (c + 1) else c end; num := r + 1;
        else ri := case when dy > 0 then rows - 1 - r else r end; num := c + 1; end if;
      else ri := r; num := c + 1; end if;
      lbl := chr(65 + ri);
      insert into public.seats (event_id, category_id, section, row_label, seat_number, x, y)
      values (p_event, (p_cats->>(sec->>'cat'))::uuid, sec->>'id', lbl, num,
              round(((sec->>'x')::numeric + lx * cos(rad) - ly * sin(rad))::numeric, 2), round(((sec->>'y')::numeric + lx * sin(rad) + ly * cos(rad))::numeric, 2))
      on conflict (event_id, section, row_label, seat_number) do nothing;
    end loop; end loop;
  end loop;
end $f$;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('af03b408-1fbc-5782-ae12-432a4c8d8b7d', 'club_lounge', 'Obsidian Club', 'Obsidian Club (demo)', 'demo-club-obsidian-club', 'jakarta', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('d6381568-2002-5244-a646-80afdc83c9f7', 'af03b408-1fbc-5782-ae12-432a4c8d8b7d', 'Denah Obsidian Club', 100, 70, '[{"kind":"stage","x":50,"y":6,"w":26,"h":7,"label":"DJ BOOTH"},{"kind":"zone","label":"DANCE FLOOR","x":50,"y":28,"w":30,"h":18},{"kind":"zone","label":"BAR","x":48,"y":68,"w":46,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('da94f698-237b-51be-a635-0d067dfb359d', 'af03b408-1fbc-5782-ae12-432a4c8d8b7d', 'obsidian-club', 'Obsidian Club', 'club', 'jakarta', 'SCBD, Jakarta Selatan', 'Klub dua tingkat dengan sistem suara line-array, LED wall 18 meter, dan deretan VIP booth menghadap DJ.', array['House','Tech house']::text[], 'Smart casual, tanpa sandal', 21, '{"days":"Rabu–Sabtu","hours":"22.00–04.00"}'::jsonb, 'img/club-main.webp', '["img/club-main.webp","img/dj-booth.webp","img/club-lounge-seating.webp","img/arena-concert.webp"]'::jsonb, 'd6381568-2002-5244-a646-80afdc83c9f7', 'published', true, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('fb89a521-0b6f-5996-a09c-382b255bc5ce', 'da94f698-237b-51be-a635-0d067dfb359d', 'S1', 'stage', 10, 10000000, 5000000, 30, 13, 9, 6, null),
  ('b8d1a539-e182-5492-a411-e20c64cf3810', 'da94f698-237b-51be-a635-0d067dfb359d', 'S2', 'stage', 10, 10000000, 5000000, 70, 13, 9, 6, null),
  ('582fe2a8-d0ee-5de8-a052-4078fa0b1da1', 'da94f698-237b-51be-a635-0d067dfb359d', 'V1', 'vip', 8, 7500000, 3750000, 8, 22, 8, 7, null),
  ('0163e74a-2957-5fc5-aa5b-25f38c239790', 'da94f698-237b-51be-a635-0d067dfb359d', 'V5', 'vip', 8, 7500000, 3750000, 92, 22, 8, 7, null),
  ('6283c235-38e3-5f13-ad41-93ed61ae8eb6', 'da94f698-237b-51be-a635-0d067dfb359d', 'V2', 'vip', 8, 6650000, 3325000, 8, 32, 8, 7, null),
  ('be40d548-a135-5d70-a464-1f39b5afa4bb', 'da94f698-237b-51be-a635-0d067dfb359d', 'V6', 'vip', 8, 6650000, 3325000, 92, 32, 8, 7, null),
  ('68ac3ef1-c382-5a86-a817-a2ee1518e5e9', 'da94f698-237b-51be-a635-0d067dfb359d', 'V3', 'vip', 8, 5750000, 2875000, 8, 42, 8, 7, null),
  ('39c1f83b-4c43-56f4-acda-3b6bbb223a0f', 'da94f698-237b-51be-a635-0d067dfb359d', 'V7', 'vip', 8, 5750000, 2875000, 92, 42, 8, 7, null),
  ('851e9309-d298-5ed3-a1e8-9391877d6273', 'da94f698-237b-51be-a635-0d067dfb359d', 'V4', 'vip', 8, 4900000, 2450000, 8, 52, 8, 7, null),
  ('09c0004a-e27a-522a-a6fa-55bb141f1044', 'da94f698-237b-51be-a635-0d067dfb359d', 'V8', 'vip', 8, 4900000, 2450000, 92, 52, 8, 7, null),
  ('f1816038-e45a-5e2f-a03f-dcb0296a84f8', 'da94f698-237b-51be-a635-0d067dfb359d', 'L1', 'sofa', 6, 4000000, 2000000, 28, 52, 10, 5, null),
  ('9bf80a08-f60b-5072-a6f1-10849335ef74', 'da94f698-237b-51be-a635-0d067dfb359d', 'L2', 'sofa', 6, 4000000, 2000000, 42, 52, 10, 5, null),
  ('93d915fa-99ec-56c8-aca6-097a2b40f598', 'da94f698-237b-51be-a635-0d067dfb359d', 'L3', 'sofa', 6, 4000000, 2000000, 58, 52, 10, 5, null),
  ('84200f2f-ac16-5504-a71a-744fa6e2e881', 'da94f698-237b-51be-a635-0d067dfb359d', 'L4', 'sofa', 6, 4000000, 2000000, 72, 52, 10, 5, null),
  ('1598e12b-51ca-5740-a15f-ab25a7418659', 'da94f698-237b-51be-a635-0d067dfb359d', 'R1', 'regular', 4, 2500000, 1250000, 26, 40, null, null, 2.6),
  ('2e2d9349-7146-569c-aafd-55de531bf5af', 'da94f698-237b-51be-a635-0d067dfb359d', 'R2', 'regular', 4, 2500000, 1250000, 36, 40, null, null, 2.6),
  ('d9f80027-1194-5428-a575-fbb896f00727', 'da94f698-237b-51be-a635-0d067dfb359d', 'R3', 'regular', 4, 2500000, 1250000, 64, 40, null, null, 2.6),
  ('6062eda1-fe17-5a15-a8a4-de363657bb86', 'da94f698-237b-51be-a635-0d067dfb359d', 'R4', 'regular', 4, 2500000, 1250000, 74, 40, null, null, 2.6),
  ('ad76f376-c020-5846-a7b0-95f9e8143758', 'da94f698-237b-51be-a635-0d067dfb359d', 'B1', 'bar', 3, 1500000, 750000, 30, 63, null, null, 2.2),
  ('9a378b4f-07e5-5a14-a711-748f1300a8ab', 'da94f698-237b-51be-a635-0d067dfb359d', 'B2', 'bar', 3, 1500000, 750000, 42, 63, null, null, 2.2),
  ('a2fc9092-037b-5b4a-a398-218d1f76844c', 'da94f698-237b-51be-a635-0d067dfb359d', 'B3', 'bar', 3, 1500000, 750000, 54, 63, null, null, 2.2),
  ('a829e653-db46-5450-af91-4142495f3c24', 'da94f698-237b-51be-a635-0d067dfb359d', 'B4', 'bar', 3, 1500000, 750000, 66, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select 'da94f698-237b-51be-a635-0d067dfb359d', d::date, 'Malam', (d::date + time '22:00') at time zone 'Asia/Jakarta',
         (d::date + time '22:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('f1cd6d5e-1ba0-52e7-a867-6ce727788e3c', 'af03b408-1fbc-5782-ae12-432a4c8d8b7d', 'da94f698-237b-51be-a635-0d067dfb359d', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('97db4a37-86ca-52f4-af3b-025a817f8e6a', 'club_lounge', 'The Velvet Room', 'The Velvet Room (demo)', 'demo-club-velvet-room', 'jakarta', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('7cc217f2-8152-5864-af4b-f3ba3ca67e52', '97db4a37-86ca-52f4-af3b-025a817f8e6a', 'Denah The Velvet Room', 100, 70, '[{"kind":"stage","x":50,"y":8,"w":22,"h":7,"label":"LIVE STAGE"},{"kind":"zone","label":"BAR","x":46,"y":68,"w":40,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('be0651ca-5086-54e9-af92-67b9604a6b11', '97db4a37-86ca-52f4-af3b-025a817f8e6a', 'velvet-room', 'The Velvet Room', 'lounge', 'jakarta', 'Senopati, Jakarta Selatan', 'Lounge hangat dengan panggung live music kecil, sofa beludru, dan menu koktail musiman.', array['Live jazz','Soul']::text[], 'Smart casual', 21, '{"days":"Setiap hari","hours":"19.00–02.00"}'::jsonb, 'img/club-lounge-seating.webp', '["img/club-lounge-seating.webp","img/jazz-lounge.webp","img/cocktail-bar.webp"]'::jsonb, '7cc217f2-8152-5864-af4b-f3ba3ca67e52', 'published', true, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('b589d16e-cd90-5195-a9c2-7d9f140f0651', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'L1', 'sofa', 6, 2250000, 1125000, 18, 24, 11, 6, null),
  ('ade50a8f-e2c9-5f87-a1f5-da56e3984eab', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'L2', 'sofa', 6, 2250000, 1125000, 34, 24, 11, 6, null),
  ('782e7c7e-ec89-514a-ae7b-adb9349ca749', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'L3', 'sofa', 6, 2250000, 1125000, 50, 24, 11, 6, null),
  ('2ebec2c8-c182-5388-a1af-ccf5c6687dc7', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'L4', 'sofa', 6, 2250000, 1125000, 66, 24, 11, 6, null),
  ('1b0086fd-8b7f-573a-af65-3b1a11b89a51', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'L5', 'sofa', 6, 2250000, 1125000, 82, 24, 11, 6, null),
  ('b01725ff-3e5f-5be2-a7dd-83bbce245e9d', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'R1', 'regular', 4, 1500000, 750000, 26, 38, null, null, 2.8),
  ('f7040133-8478-5281-a1a0-7be0ee77093d', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'R2', 'regular', 4, 1500000, 750000, 42, 38, null, null, 2.8),
  ('1391fcbe-6cc5-5eb3-a99b-62586063fb93', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'R3', 'regular', 4, 1500000, 750000, 58, 38, null, null, 2.8),
  ('3304c05d-f9c9-5d19-a4c7-fd26abe53c8a', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'R4', 'regular', 4, 1500000, 750000, 74, 38, null, null, 2.8),
  ('7ae9233c-3561-57a9-a210-042fdb9a0959', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'V1', 'vip', 10, 4800000, 2400000, 12, 46, 10, 10, null),
  ('b427a687-88cb-5b3d-a0fb-fd6d610da7f1', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'V2', 'vip', 10, 4800000, 2400000, 88, 46, 10, 10, null),
  ('d9aae243-d814-5835-a458-fa0f3e0ed8d2', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'V3', 'vip', 8, 3600000, 1800000, 30, 52, 10, 6, null),
  ('879bdcd1-cf3f-5dfa-a58d-e834fda79fd9', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'V4', 'vip', 8, 3600000, 1800000, 50, 52, 10, 6, null),
  ('d42c1f3a-dbc7-5e56-aa16-d576f606b534', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'V5', 'vip', 8, 3600000, 1800000, 70, 52, 10, 6, null),
  ('f8111a9e-34da-53e1-ab42-469c2a19804d', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'B1', 'bar', 2, 750000, 375000, 34, 63, null, null, 2.2),
  ('810407dd-f3f0-5e19-a8f0-7829f9a139b2', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'B2', 'bar', 2, 750000, 375000, 46, 63, null, null, 2.2),
  ('b73141c6-9cf4-593f-a6bb-cdeb08732d98', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'B3', 'bar', 2, 750000, 375000, 58, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select 'be0651ca-5086-54e9-af92-67b9604a6b11', d::date, 'Malam', (d::date + time '19:00') at time zone 'Asia/Jakarta',
         (d::date + time '19:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('a9073c0c-b6f3-5c1c-a9f5-4926f4da2b78', '97db4a37-86ca-52f4-af3b-025a817f8e6a', 'be0651ca-5086-54e9-af92-67b9604a6b11', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('171095b5-d48c-5d7d-af91-af6b72218326', 'club_lounge', 'Helios Sky Bar', 'Helios Sky Bar (demo)', 'demo-club-helios-sky', 'bali', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('f0c94636-8c7a-5c32-ad41-64b9521f854b', '171095b5-d48c-5d7d-af91-af6b72218326', 'Denah Helios Sky Bar', 100, 70, '[{"kind":"stage","x":50,"y":7,"w":20,"h":6,"label":"DJ DECK"},{"kind":"zone","label":"SKYLINE VIEW · KACA","x":50,"y":68.5,"w":96,"h":2,"glass":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('28da498c-4099-5ca4-af4d-3da8c67c14c9', '171095b5-d48c-5d7d-af91-af6b72218326', 'helios-sky', 'Helios Sky Bar', 'rooftop', 'bali', 'Seminyak, Badung', 'Rooftop dengan cabana menghadap matahari terbenam dan DJ deck di tengah.', array['Deep house','Sunset set']::text[], 'Resort chic', 18, '{"days":"Setiap hari","hours":"16.00–01.00"}'::jsonb, 'img/rooftop-lights.webp', '["img/rooftop-lights.webp","img/rooftop-corner.webp","img/riverfront-night.webp"]'::jsonb, 'f0c94636-8c7a-5c32-ad41-64b9521f854b', 'published', true, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('699b0309-3630-573c-ad4d-98b0e710cbe7', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'C1', 'vip', 8, 5200000, 2600000, 14, 60, 12, 7, null),
  ('aaaf6657-ea08-5333-aa28-2b86d10480dc', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'C2', 'vip', 8, 5200000, 2600000, 30, 60, 12, 7, null),
  ('d59f6acf-08cf-58ea-aabc-7f145f6a4080', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'C3', 'vip', 8, 5200000, 2600000, 46, 60, 12, 7, null),
  ('39227386-8159-5e2d-abf2-d2a7abb64b0c', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'C4', 'vip', 8, 5200000, 2600000, 62, 60, 12, 7, null),
  ('0cbb832e-6b02-5571-a8db-d049e971fb9e', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'C5', 'vip', 8, 5200000, 2600000, 78, 60, 12, 7, null),
  ('58293953-94f5-540b-ad8c-729251467200', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'R1', 'regular', 4, 2000000, 1000000, 20, 42, null, null, 2.8),
  ('4bca9d2f-59b5-5b92-a68c-01bee83eee5c', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'R2', 'regular', 4, 2000000, 1000000, 36, 42, null, null, 2.8),
  ('7e3c19bc-7345-518c-a84f-fb2a3b3d3c18', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'R3', 'regular', 4, 2000000, 1000000, 52, 42, null, null, 2.8),
  ('b8aca996-5704-570a-a6d2-9b14688ce221', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'R4', 'regular', 4, 2000000, 1000000, 68, 42, null, null, 2.8),
  ('c87238e5-26d8-5270-a35b-c2a9d3e77c5a', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'R5', 'regular', 4, 2000000, 1000000, 84, 42, null, null, 2.8),
  ('b4dac78b-9541-5a46-abf1-5c7d70b60dc5', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'L1', 'sofa', 6, 3200000, 1600000, 10, 26, 10, 8, null),
  ('cbafa18c-0b57-5a30-aabb-f58911c55ad3', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'L2', 'sofa', 6, 3200000, 1600000, 90, 26, 10, 8, null),
  ('652dc2bf-812b-5ae0-aa34-a589cec28650', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'S1', 'stage', 8, 6800000, 3400000, 32, 14, 9, 6, null),
  ('21e32186-18a4-5b7f-a6d8-178d5fdb85bc', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'S2', 'stage', 8, 6800000, 3400000, 68, 14, 9, 6, null)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select '28da498c-4099-5ca4-af4d-3da8c67c14c9', d::date, 'Malam', (d::date + time '16:00') at time zone 'Asia/Jakarta',
         (d::date + time '16:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('776623a5-32b7-567f-a546-0ef30f271d9a', '171095b5-d48c-5d7d-af91-af6b72218326', '28da498c-4099-5ca4-af4d-3da8c67c14c9', 'scene_3d', 'rooftop', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('8895594f-e4c5-581a-a01f-0069de3e2fda', 'club_lounge', 'Pulse Warehouse', 'Pulse Warehouse (demo)', 'demo-club-pulse-warehouse', 'jakarta', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('90ac0adc-9e7e-5553-aafa-e03252029c6e', '8895594f-e4c5-581a-a01f-0069de3e2fda', 'Denah Pulse Warehouse', 100, 70, '[{"kind":"stage","x":50,"y":6,"w":26,"h":7,"label":"DJ BOOTH"},{"kind":"zone","label":"DANCE FLOOR","x":50,"y":28,"w":30,"h":18},{"kind":"zone","label":"BAR","x":48,"y":68,"w":46,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('cdea03aa-23e2-5605-afed-b3f4eb1e3d00', '8895594f-e4c5-581a-a01f-0069de3e2fda', 'pulse-warehouse', 'Pulse Warehouse', 'club', 'jakarta', 'Kemang, Jakarta Selatan', 'Gudang industrial dengan lantai dansa besar dan booth DJ di tengah ruangan.', array['Techno','Electro']::text[], 'Bebas rapi', 21, '{"days":"Jumat–Sabtu","hours":"23.00–05.00"}'::jsonb, 'img/dj-booth.webp', '["img/dj-booth.webp","img/club-main.webp","img/concert-silhouette.webp"]'::jsonb, '90ac0adc-9e7e-5553-aafa-e03252029c6e', 'published', false, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('7e28120e-40e6-5b04-ae03-d34a9802a79d', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'S1', 'stage', 10, 7200000, 3600000, 30, 13, 9, 6, null),
  ('1f14160a-fb9c-520f-a752-339704834b91', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'S2', 'stage', 10, 7200000, 3600000, 70, 13, 9, 6, null),
  ('bf7f8d5d-aa1e-56b4-a9a5-79792114c3d9', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V1', 'vip', 8, 5400000, 2700000, 8, 22, 8, 7, null),
  ('03d8d0b3-ba0e-5182-a169-522d058a700a', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V5', 'vip', 8, 5400000, 2700000, 92, 22, 8, 7, null),
  ('4f4d9acf-905f-5041-a194-3c9aa9f9a0e9', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V2', 'vip', 8, 4750000, 2375000, 8, 32, 8, 7, null),
  ('0fd13550-e721-564c-a712-365fbdcd4bc0', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V6', 'vip', 8, 4750000, 2375000, 92, 32, 8, 7, null),
  ('cce3ee9f-2578-57d4-a888-afe673aef11c', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V3', 'vip', 8, 4150000, 2075000, 8, 42, 8, 7, null),
  ('139cdbf3-de72-514b-abf1-d726bb6622ed', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V7', 'vip', 8, 4150000, 2075000, 92, 42, 8, 7, null),
  ('14da469e-2e5e-58cf-ab0e-5fee1d5767f8', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V4', 'vip', 8, 3500000, 1750000, 8, 52, 8, 7, null),
  ('90300a09-9521-5ee9-a388-5a44423ce6d1', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'V8', 'vip', 8, 3500000, 1750000, 92, 52, 8, 7, null),
  ('3292e91f-e2ac-5b49-a1e6-fb1c24ce1347', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'L1', 'sofa', 6, 2900000, 1450000, 28, 52, 10, 5, null),
  ('ad22a0b9-0892-52f0-af79-0bbee6abafc2', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'L2', 'sofa', 6, 2900000, 1450000, 42, 52, 10, 5, null),
  ('66d59aa5-3311-541f-ae48-268eefbd5827', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'L3', 'sofa', 6, 2900000, 1450000, 58, 52, 10, 5, null),
  ('945ca4dc-05cb-506b-a7d4-e1b8cc85069e', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'L4', 'sofa', 6, 2900000, 1450000, 72, 52, 10, 5, null),
  ('b43d09cc-609f-564f-a86d-aedc454b56f7', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'R1', 'regular', 4, 1800000, 900000, 26, 40, null, null, 2.6),
  ('50139d7b-2b80-5b5a-a4af-02da20321838', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'R2', 'regular', 4, 1800000, 900000, 36, 40, null, null, 2.6),
  ('6cd429c1-1fce-5202-a157-5cca319ba71c', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'R3', 'regular', 4, 1800000, 900000, 64, 40, null, null, 2.6),
  ('dd473ac5-d11b-52ec-a0d6-b3ad7651541d', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'R4', 'regular', 4, 1800000, 900000, 74, 40, null, null, 2.6),
  ('5b17d570-3ee7-5476-a69c-bbd99c0b0c12', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'B1', 'bar', 3, 1100000, 550000, 30, 63, null, null, 2.2),
  ('a9297fa8-5b79-5beb-a03f-8bd8ebd682df', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'B2', 'bar', 3, 1100000, 550000, 42, 63, null, null, 2.2),
  ('724ca6e1-7401-5101-a6d4-6ca394a8dc3d', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'B3', 'bar', 3, 1100000, 550000, 54, 63, null, null, 2.2),
  ('719a1eb9-feaf-5fce-a9bd-700f48059efd', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'B4', 'bar', 3, 1100000, 550000, 66, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', d::date, 'Malam', (d::date + time '23:00') at time zone 'Asia/Jakarta',
         (d::date + time '23:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('1be4db80-0882-562d-a0e5-d59dcc7de176', '8895594f-e4c5-581a-a01f-0069de3e2fda', 'cdea03aa-23e2-5605-afed-b3f4eb1e3d00', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('e11eff92-bf9f-5e3c-aa61-43a724960017', 'club_lounge', 'Cobalt Jazz Bar', 'Cobalt Jazz Bar (demo)', 'demo-club-cobalt-jazz-bar', 'bandung', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('ffc3a95c-d5a9-5707-a9b1-40ab425c199e', 'e11eff92-bf9f-5e3c-aa61-43a724960017', 'Denah Cobalt Jazz Bar', 100, 70, '[{"kind":"stage","x":50,"y":8,"w":22,"h":7,"label":"LIVE STAGE"},{"kind":"zone","label":"BAR","x":46,"y":68,"w":40,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'e11eff92-bf9f-5e3c-aa61-43a724960017', 'cobalt-jazz-bar', 'Cobalt Jazz Bar', 'bar', 'bandung', 'Braga, Bandung', 'Bar musik hidup legendaris versi demo, dengan meja dekat panggung untuk penikmat jazz.', array['Jazz','Blues']::text[], 'Bebas rapi', 18, '{"days":"Selasa–Minggu","hours":"18.00–01.00"}'::jsonb, 'img/jazz-lounge.webp', '["img/jazz-lounge.webp","img/cocktail-bar.webp","img/jazz-concert.webp"]'::jsonb, 'ffc3a95c-d5a9-5707-a9b1-40ab425c199e', 'published', false, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('9696d414-7de6-5c0b-a328-be2c9764252f', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'L1', 'sofa', 6, 1200000, 600000, 18, 24, 11, 6, null),
  ('179ff1da-f021-50ec-acea-b7d3da6ec915', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'L2', 'sofa', 6, 1200000, 600000, 34, 24, 11, 6, null),
  ('586ae23a-3ea2-5a8c-a348-3fcfd92d31a3', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'L3', 'sofa', 6, 1200000, 600000, 50, 24, 11, 6, null),
  ('772d12b9-5964-5622-a4e2-1847025628a9', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'L4', 'sofa', 6, 1200000, 600000, 66, 24, 11, 6, null),
  ('663fb8c9-2cfb-5605-ade3-f174359e77ad', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'L5', 'sofa', 6, 1200000, 600000, 82, 24, 11, 6, null),
  ('70b521f3-a004-5536-ae33-dc73bb8bd0c8', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'R1', 'regular', 4, 800000, 400000, 26, 38, null, null, 2.8),
  ('016aa104-0baf-54c8-acfa-1856cd2b803b', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'R2', 'regular', 4, 800000, 400000, 42, 38, null, null, 2.8),
  ('34faaa03-b551-5292-ac5d-667222728916', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'R3', 'regular', 4, 800000, 400000, 58, 38, null, null, 2.8),
  ('c747a6e3-fd4d-5787-a6e1-a22c75f9af9a', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'R4', 'regular', 4, 800000, 400000, 74, 38, null, null, 2.8),
  ('ca9df94a-c70a-5fc1-a110-fca735955dd6', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'V1', 'vip', 10, 2550000, 1275000, 12, 46, 10, 10, null),
  ('cacbb8dc-b3de-5bdf-affe-cf8042c85620', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'V2', 'vip', 10, 2550000, 1275000, 88, 46, 10, 10, null),
  ('a37c1131-d6c4-5977-a619-9d25f3478a6b', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'V3', 'vip', 8, 1900000, 950000, 30, 52, 10, 6, null),
  ('b9ee992c-f4f2-5f2c-aeaf-7c9ab935a0f9', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'V4', 'vip', 8, 1900000, 950000, 50, 52, 10, 6, null),
  ('9eab4b99-7684-572e-a98e-933361effa66', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'V5', 'vip', 8, 1900000, 950000, 70, 52, 10, 6, null),
  ('ce0698ab-eec6-5216-a354-cb99ba17c8ac', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'B1', 'bar', 2, 400000, 200000, 34, 63, null, null, 2.2),
  ('e8d530ca-c4cd-5f4f-af17-476c656656ce', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'B2', 'bar', 2, 400000, 200000, 46, 63, null, null, 2.2),
  ('007a9301-353a-56d6-a88a-63f2ced39d99', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'B3', 'bar', 2, 400000, 200000, 58, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', d::date, 'Malam', (d::date + time '18:00') at time zone 'Asia/Jakarta',
         (d::date + time '18:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('9aea3168-8d0d-5c44-a98f-c683571c0702', 'e11eff92-bf9f-5e3c-aa61-43a724960017', '35b7bf0b-00f7-5441-a797-ddbfc54d08f9', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('f6e879f5-757b-57c1-adfd-6e50629e594b', 'club_lounge', 'Aurora Club', 'Aurora Club (demo)', 'demo-club-aurora-club-surabaya', 'surabaya', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('cd75d5f9-1a0c-539a-a7b2-786b83893d53', 'f6e879f5-757b-57c1-adfd-6e50629e594b', 'Denah Aurora Club', 100, 70, '[{"kind":"stage","x":50,"y":6,"w":26,"h":7,"label":"DJ BOOTH"},{"kind":"zone","label":"DANCE FLOOR","x":50,"y":28,"w":30,"h":18},{"kind":"zone","label":"BAR","x":48,"y":68,"w":46,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('3532d443-7add-5c31-aec6-97b4d6fad3a9', 'f6e879f5-757b-57c1-adfd-6e50629e594b', 'aurora-club-surabaya', 'Aurora Club', 'club', 'surabaya', 'Tunjungan, Surabaya', 'Klub besar dengan panggung untuk guest DJ dan VIP booth bertingkat.', array['EDM','Hip hop']::text[], 'Smart casual', 21, '{"days":"Kamis–Sabtu","hours":"22.00–03.00"}'::jsonb, 'img/arena-concert.webp', '["img/arena-concert.webp","img/club-main.webp","img/dj-booth.webp"]'::jsonb, 'cd75d5f9-1a0c-539a-a7b2-786b83893d53', 'published', true, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('3b75dd2d-fded-52a4-a30e-37b1151613c6', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'S1', 'stage', 10, 8000000, 4000000, 30, 13, 9, 6, null),
  ('ad56aa61-1570-54e2-adea-f5eeccf13b33', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'S2', 'stage', 10, 8000000, 4000000, 70, 13, 9, 6, null),
  ('9830476e-9488-5b8d-a7c7-054d362cc31b', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V1', 'vip', 8, 6000000, 3000000, 8, 22, 8, 7, null),
  ('6438d052-ea2a-5e98-a507-6e2ca2f0267f', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V5', 'vip', 8, 6000000, 3000000, 92, 22, 8, 7, null),
  ('e5f69078-f5d0-5b62-a618-29ea19a9dedb', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V2', 'vip', 8, 5300000, 2650000, 8, 32, 8, 7, null),
  ('fdb91809-7d95-565d-ab1a-55cff62aa91b', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V6', 'vip', 8, 5300000, 2650000, 92, 32, 8, 7, null),
  ('2135213f-695a-5820-ae2c-d6f44ebfbdfb', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V3', 'vip', 8, 4600000, 2300000, 8, 42, 8, 7, null),
  ('018a8927-a15f-5fb6-af3a-19293eef205f', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V7', 'vip', 8, 4600000, 2300000, 92, 42, 8, 7, null),
  ('3775636e-ae05-5109-a86d-9b782d21d46a', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V4', 'vip', 8, 3900000, 1950000, 8, 52, 8, 7, null),
  ('bc3ac182-4f37-5bd8-adfc-10ca843d699c', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'V8', 'vip', 8, 3900000, 1950000, 92, 52, 8, 7, null),
  ('f336b275-dca8-5f8a-ac56-79e7f3761461', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'L1', 'sofa', 6, 3200000, 1600000, 28, 52, 10, 5, null),
  ('958b20d3-c1a9-56ba-a112-c010761cebb7', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'L2', 'sofa', 6, 3200000, 1600000, 42, 52, 10, 5, null),
  ('3f02243c-61c6-5d0d-a039-9ba46dd09723', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'L3', 'sofa', 6, 3200000, 1600000, 58, 52, 10, 5, null),
  ('017ff372-a943-5c09-a828-5ed5064a8448', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'L4', 'sofa', 6, 3200000, 1600000, 72, 52, 10, 5, null),
  ('0e0c0317-7850-5b50-a874-9c5b7fee8292', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'R1', 'regular', 4, 2000000, 1000000, 26, 40, null, null, 2.6),
  ('28f529a6-6080-54f6-ae9b-02e34b6baa0d', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'R2', 'regular', 4, 2000000, 1000000, 36, 40, null, null, 2.6),
  ('81eda7c6-0f67-5ee0-ad28-9fd2d1b1a89e', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'R3', 'regular', 4, 2000000, 1000000, 64, 40, null, null, 2.6),
  ('11bfd5f6-5c1f-5a68-a5d5-48e7a45da4d6', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'R4', 'regular', 4, 2000000, 1000000, 74, 40, null, null, 2.6),
  ('0588df3e-ff54-5749-a5db-0743262e9b22', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'B1', 'bar', 3, 1200000, 600000, 30, 63, null, null, 2.2),
  ('ae7bb5e7-8401-5eee-aa58-19a17195fffb', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'B2', 'bar', 3, 1200000, 600000, 42, 63, null, null, 2.2),
  ('6863c4e1-f64b-54d4-a2b6-b70efa7b4132', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'B3', 'bar', 3, 1200000, 600000, 54, 63, null, null, 2.2),
  ('3769d0e7-4463-5e40-a2e8-87670d5e6531', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'B4', 'bar', 3, 1200000, 600000, 66, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select '3532d443-7add-5c31-aec6-97b4d6fad3a9', d::date, 'Malam', (d::date + time '22:00') at time zone 'Asia/Jakarta',
         (d::date + time '22:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('f497af12-5148-5254-ae89-e8006cd129c1', 'f6e879f5-757b-57c1-adfd-6e50629e594b', '3532d443-7add-5c31-aec6-97b4d6fad3a9', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('b9b2af89-b82b-553f-a86b-ff3c09abcabd', 'club_lounge', 'Mixology House', 'Mixology House (demo)', 'demo-club-mixology-house', 'jakarta', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('a503ef04-8a8d-5fe7-a0f6-872138cd5bea', 'b9b2af89-b82b-553f-a86b-ff3c09abcabd', 'Denah Mixology House', 100, 70, '[{"kind":"stage","x":50,"y":8,"w":22,"h":7,"label":"LIVE STAGE"},{"kind":"zone","label":"BAR","x":46,"y":68,"w":40,"h":3,"bar":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'b9b2af89-b82b-553f-a86b-ff3c09abcabd', 'mixology-house', 'Mixology House', 'bar', 'jakarta', 'Menteng, Jakarta Pusat', 'Bar koktail dengan meja bar menghadap bartender dan area sofa untuk grup.', array['Lounge','Acoustic']::text[], 'Bebas rapi', 18, '{"days":"Setiap hari","hours":"17.00–01.00"}'::jsonb, 'img/cocktail-bar.webp', '["img/cocktail-bar.webp","img/jazz-lounge.webp","img/club-lounge-seating.webp"]'::jsonb, 'a503ef04-8a8d-5fe7-a0f6-872138cd5bea', 'published', false, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('0adb2d75-5b37-5ea3-ab76-b95e31764263', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'L1', 'sofa', 6, 900000, 450000, 18, 24, 11, 6, null),
  ('f1a96e69-5237-530e-a691-f8f570c8fc02', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'L2', 'sofa', 6, 900000, 450000, 34, 24, 11, 6, null),
  ('d18fe420-e732-52e2-aa29-4b7a3f47b5ce', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'L3', 'sofa', 6, 900000, 450000, 50, 24, 11, 6, null),
  ('14680650-dee0-5cce-a0cc-7530e1ac602d', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'L4', 'sofa', 6, 900000, 450000, 66, 24, 11, 6, null),
  ('80d847fa-b1a9-5ae2-abb4-e262f5c451c1', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'L5', 'sofa', 6, 900000, 450000, 82, 24, 11, 6, null),
  ('bfb5dd60-b398-50a8-a480-d12515d4901d', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'R1', 'regular', 4, 600000, 300000, 26, 38, null, null, 2.8),
  ('a8bc0187-5b11-538c-a2b4-2aab51cc39e9', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'R2', 'regular', 4, 600000, 300000, 42, 38, null, null, 2.8),
  ('a45382ac-d4b4-5df4-a9f3-01a0b8541cd0', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'R3', 'regular', 4, 600000, 300000, 58, 38, null, null, 2.8),
  ('b13908b2-8550-56ae-a81c-9471353e9eb8', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'R4', 'regular', 4, 600000, 300000, 74, 38, null, null, 2.8),
  ('d0dead4e-2239-5c34-a53e-484d9c29d33a', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'V1', 'vip', 10, 1900000, 950000, 12, 46, 10, 10, null),
  ('c0d5b956-b228-5509-a64f-e96478765638', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'V2', 'vip', 10, 1900000, 950000, 88, 46, 10, 10, null),
  ('0c92be1a-93a2-5148-a3de-77b5918cabd4', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'V3', 'vip', 8, 1450000, 725000, 30, 52, 10, 6, null),
  ('5a7357eb-d553-5e8a-a467-098b0dd315d7', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'V4', 'vip', 8, 1450000, 725000, 50, 52, 10, 6, null),
  ('3e908946-6321-5ac5-a0c5-964ef28dff34', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'V5', 'vip', 8, 1450000, 725000, 70, 52, 10, 6, null),
  ('ada79810-46dd-5e03-afa1-96e1cc5cdd2e', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'B1', 'bar', 2, 300000, 150000, 34, 63, null, null, 2.2),
  ('d8b493ed-bacf-52da-a208-bdafc0e8c757', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'B2', 'bar', 2, 300000, 150000, 46, 63, null, null, 2.2),
  ('15ee8939-be9b-5041-a9e4-0d9a699f9023', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'B3', 'bar', 2, 300000, 150000, 58, 63, null, null, 2.2)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', d::date, 'Malam', (d::date + time '17:00') at time zone 'Asia/Jakarta',
         (d::date + time '17:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('74573889-21aa-51a0-a32b-4e44fc304eb2', 'b9b2af89-b82b-553f-a86b-ff3c09abcabd', '4d16b152-c11a-5aa2-a7d5-0b24cedce7f3', 'scene_3d', 'club', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
insert into public.partners (id, type, display_name, legal_name, slug, city_id, status, verified_at) values ('e582af21-4370-55a5-a910-3b524074afb6', 'club_lounge', 'Lantern Rooftop', 'Lantern Rooftop (demo)', 'demo-club-lantern-rooftop-jkt', 'jakarta', 'verified', now()) on conflict (id) do nothing;
insert into public.floor_plans (id, partner_id, name, width, depth, elements, is_demo) values ('a4329dcd-6182-5f95-aa12-7cbaeaad7b8c', 'e582af21-4370-55a5-a910-3b524074afb6', 'Denah Lantern Rooftop', 100, 70, '[{"kind":"stage","x":50,"y":7,"w":20,"h":6,"label":"DJ DECK"},{"kind":"zone","label":"SKYLINE VIEW · KACA","x":50,"y":68.5,"w":96,"h":2,"glass":true}]'::jsonb, true) on conflict (id) do nothing;
insert into public.clubs (id, partner_id, slug, name, type, city_id, area, description, music, dress_code, min_age, schedule, cover_url, photos, floor_plan_id, status, is_featured, is_demo, cancellation_policy) values ('1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'e582af21-4370-55a5-a910-3b524074afb6', 'lantern-rooftop-jkt', 'Lantern Rooftop', 'rooftop', 'jakarta', 'Sudirman, Jakarta Pusat', 'Rooftop lantai 46 dengan cabana kaca menghadap gedung-gedung SCBD.', array['Nu-disco','Lounge']::text[], 'Smart casual', 21, '{"days":"Setiap hari","hours":"17.00–02.00"}'::jsonb, 'img/rooftop-corner.webp', '["img/rooftop-corner.webp","img/scbd-night.webp","img/rooftop-lights.webp"]'::jsonb, 'a4329dcd-6182-5f95-aa12-7cbaeaad7b8c', 'published', true, true, 'Deposit hangus bila tidak datang tanpa kabar (contoh kebijakan demo).') on conflict (id) do nothing;
insert into public.club_tables (id, club_id, code, category, capacity, min_spend, deposit_amount, x, y, w, h, r) values
  ('504fe065-b1b9-53be-af14-75d58d3afac5', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'C1', 'vip', 8, 4400000, 2200000, 14, 60, 12, 7, null),
  ('6f558d10-e74e-53d9-a8e9-eefbf087c987', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'C2', 'vip', 8, 4400000, 2200000, 30, 60, 12, 7, null),
  ('712f45a1-f3c2-5b43-a192-dd08883baf44', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'C3', 'vip', 8, 4400000, 2200000, 46, 60, 12, 7, null),
  ('6bff6df4-0954-5f02-a5c0-2b5ec3dd78a5', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'C4', 'vip', 8, 4400000, 2200000, 62, 60, 12, 7, null),
  ('a5c03414-9cb0-5ac7-a6d9-4d32026ce55c', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'C5', 'vip', 8, 4400000, 2200000, 78, 60, 12, 7, null),
  ('a1e8109a-96fc-525e-a2c0-65c359e8eb10', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'R1', 'regular', 4, 1700000, 850000, 20, 42, null, null, 2.8),
  ('d50de2f8-f673-5493-aa74-5e80be8b3039', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'R2', 'regular', 4, 1700000, 850000, 36, 42, null, null, 2.8),
  ('4eff9182-f538-595f-a8b5-ef43e6cdce9b', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'R3', 'regular', 4, 1700000, 850000, 52, 42, null, null, 2.8),
  ('028d2043-50ea-5026-a62b-f2fc75baacc5', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'R4', 'regular', 4, 1700000, 850000, 68, 42, null, null, 2.8),
  ('b245d3b4-0a8f-581c-ab79-ad99e73b6854', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'R5', 'regular', 4, 1700000, 850000, 84, 42, null, null, 2.8),
  ('3428e376-ae1f-5b03-aed5-948e8dbfafef', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'L1', 'sofa', 6, 2700000, 1350000, 10, 26, 10, 8, null),
  ('2c509c16-e2b5-5264-ad91-79c3a5037622', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'L2', 'sofa', 6, 2700000, 1350000, 90, 26, 10, 8, null),
  ('f880b96e-e41d-50da-aa74-1b81f14cc959', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'S1', 'stage', 8, 5800000, 2900000, 32, 14, 9, 6, null),
  ('ad17c358-8ee7-5bce-a3e8-a8b2c7fb2949', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'S2', 'stage', 8, 5800000, 2900000, 68, 14, 9, 6, null)
on conflict (id) do nothing;
insert into public.club_sessions (club_id, session_date, name, starts_at, ends_at)
  select '1446cb95-4e12-5d04-a8a2-4938bf2b0883', d::date, 'Malam', (d::date + time '17:00') at time zone 'Asia/Jakarta',
         (d::date + time '17:00') at time zone 'Asia/Jakarta' + interval '6 hours'
  from generate_series((now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date + 13, interval '1 day') d
  on conflict (club_id, session_date, name) do nothing;
insert into public.pov_assets (id, partner_id, club_id, asset_type, scene_key, caption, is_demo) values ('b1e15ac6-e623-5cf5-ade9-e09dedf89229', 'e582af21-4370-55a5-a910-3b524074afb6', '1446cb95-4e12-5d04-a8a2-4938bf2b0883', 'scene_3d', 'rooftop', 'Simulasi 3D dari denah — bukan foto asli', true) on conflict (id) do nothing;
commit;
