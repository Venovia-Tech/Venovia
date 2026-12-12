#!/usr/bin/env bash
# Membuat database uji lokal dari nol: shim Supabase + semua migrasi (+ seed dev bila diminta).
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="${PGDATABASE:-venovia_test}"
export PGHOST="${PGHOST:-/tmp/pg}" PGPORT="${PGPORT:-54329}" PGUSER="${PGUSER:-postgres}"
dropdb --if-exists "$DB" && createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/tests/supabase-shim.sql"
for f in "$DIR"/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
if [ "${WITH_SEED:-1}" = "1" ]; then psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/dev/seed-dev.sql"; fi
echo "OK: database $DB siap"
