#!/usr/bin/env bash
# Prueba CUADRA PRO en un PostgreSQL DESECHABLE creado en un directorio temporal.
# Crea el clúster, aplica preludio, fixture, las migraciones CUADRA PRO, assertions.sql
# las pruebas P0 de aceptación (secuenciales y concurrentes) y las de la fase 2
# (validador-fase2.sql), las de la fase 3 (ausencias-fase3.sql) y las de la fase 4
# (descansos-fase4.sql), de la fase 5 (publicacion-fase5.sql y publicacion-concurrente.sql)
# de la fase 6 (control-horas-fase6.sql) y de la fase 7 (historial-fase7.sql).
# Al terminar lo borra.
# Nunca apunta a QA ni a producción: solo usa un socket Unix local propio.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$BIN/initdb" ] || { echo "No hay PostgreSQL local (initdb). Define PG_BIN." >&2; exit 2; }
DIR="$(mktemp -d)"; PUERTO="${PG_PUERTO:-55433}"
COMO=(); if [ "$(id -u)" = 0 ]; then chown -R postgres "$DIR"; COMO=(su postgres -s /bin/bash -c); fi
ejecutar() { if [ ${#COMO[@]} -gt 0 ]; then "${COMO[@]}" "$*"; else bash -c "$*"; fi; }
limpiar() { ejecutar "'$BIN/pg_ctl' -D '$DIR/data' -m immediate stop" >/dev/null 2>&1 || true; rm -rf -- "$DIR"; }
trap limpiar EXIT
ejecutar "'$BIN/initdb' -D '$DIR/data' -U postgres -A trust -E UTF8 --locale=C.UTF-8" >/dev/null
ejecutar "'$BIN/pg_ctl' -D '$DIR/data' -o \"-p $PUERTO -k $DIR -c listen_addresses=''\" -l '$DIR/log' -w start" >/dev/null
Q=(psql -h "$DIR" -p "$PUERTO" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${Q[@]}" -c "create database cuadra_test" >/dev/null
Q=(psql -h "$DIR" -p "$PUERTO" -U postgres -d cuadra_test -v ON_ERROR_STOP=1 -q)
echo "PostgreSQL: $("${Q[@]}" -tAc 'show server_version')"
"${Q[@]}" -f "$RAIZ/tests/cuadra-pro-db/preludio-local.sql"
"${Q[@]}" -f "$RAIZ/tests/cuadra-pro-db/la-suite-baseline-relevante.sql"
for f in "$RAIZ"/supabase/migrations/20261230*_cuadra_pro_*.sql; do
  echo "migración: $(basename "$f")"
  "${Q[@]}" -c "set client_min_messages=warning" -f "$f"
done
"${Q[@]}" -f "$RAIZ/tests/cuadra-pro-db/assertions.sql" && echo "assertions.sql: ok"
"${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/aceptacion-propuesta.sql"
if [ -f "$RAIZ/tests/cuadra-pro-db/aceptacion-concurrente.sql" ]; then
  "${Q[@]}" -P pager=off -v socket="$DIR" -v puerto="$PUERTO" -f "$RAIZ/tests/cuadra-pro-db/aceptacion-concurrente.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/validador-fase2.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/validador-fase2.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/ausencias-fase3.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/ausencias-fase3.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/descansos-fase4.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/descansos-fase4.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/publicacion-fase5.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/publicacion-fase5.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/control-horas-fase6.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/control-horas-fase6.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/historial-fase7.sql" ]; then
  "${Q[@]}" -P pager=off -f "$RAIZ/tests/cuadra-pro-db/historial-fase7.sql"
fi
if [ -f "$RAIZ/tests/cuadra-pro-db/publicacion-concurrente.sql" ]; then
  "${Q[@]}" -P pager=off -v socket="$DIR" -v puerto="$PUERTO" -f "$RAIZ/tests/cuadra-pro-db/publicacion-concurrente.sql"
fi
echo "CUADRA_PRO_POSTGRES_OK"
