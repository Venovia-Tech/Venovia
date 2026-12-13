#!/usr/bin/env bash
# Menyalakan PostgreSQL lokal sekali pakai untuk uji (Linux, butuh paket postgresql + contrib).
set -euo pipefail
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
DIR=${PGDIR:-/tmp/pg}
mkdir -p "$DIR"
if [ "$(id -u)" = 0 ]; then RUN="su postgres -c"; id postgres >/dev/null 2>&1 || useradd -m postgres; chown postgres "$DIR"; else RUN="bash -c"; fi
[ -f "$DIR/data/PG_VERSION" ] || $RUN "$BIN/initdb -D $DIR/data -A trust >/dev/null"
$RUN "$BIN/pg_ctl -D $DIR/data -o '-p ${PGPORT:-54329} -k $DIR' -l $DIR/log -w status >/dev/null 2>&1 || $BIN/pg_ctl -D $DIR/data -o '-p ${PGPORT:-54329} -k $DIR' -l $DIR/log -w start >/dev/null"
echo "PostgreSQL lokal siap di $DIR port ${PGPORT:-54329}"
