#!/usr/bin/env bash
# Menggabungkan semua migrasi (TANPA seed demo) menjadi satu file untuk proyek Supabase production.
# Pakai: bash supabase/scripts/bundle-production.sh > /tmp/venovia-production.sql
set -euo pipefail
cd "$(dirname "$0")/../migrations"
echo "-- VENOVIA production schema, dibuat $(date -u +%Y-%m-%dT%H:%MZ) dari commit $(git rev-parse --short HEAD 2>/dev/null || echo '?')"
echo "-- Tanpa data demo. Jalankan sekali di proyek production yang masih kosong."
for f in *.sql; do
  echo; echo "-- ===== $f ====="; cat "$f"
done
echo
echo "-- Simulator pembayaran WAJIB mati di production"
echo "insert into public.app_settings(key, value) values ('payments.simulator_enabled', 'false'::jsonb)"
echo "  on conflict (key) do update set value = 'false'::jsonb;"
