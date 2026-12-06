#!/usr/bin/env bash
# Aplica todas as migrations (em ordem) + RLS num banco novo e compara o esquema com um banco de referência.
# Uso: PGHOST=127.0.0.1 PGPORT=5433 PGUSER=crm PGPASSWORD=crm scripts/check-migrations.sh [banco_de_referencia]
# Não substitui `prisma migrate deploy` (que usa o motor do Prisma), mas pega erro de SQL e de ordem.
set -euo pipefail
REF="${1:-crmclinicas_test}"; FRESH="crm_fresh_$$"
cd "$(dirname "$0")/.."
psql -q -v ON_ERROR_STOP=1 postgres -c "CREATE DATABASE $FRESH"
trap 'psql -q postgres -c "DROP DATABASE IF EXISTS $FRESH" >/dev/null' EXIT
for d in $(ls -d prisma/migrations/*/ | sort); do psql -q -v ON_ERROR_STOP=1 "$FRESH" -f "$d/migration.sql" >/dev/null; done
psql -q -v ON_ERROR_STOP=1 "$FRESH" -f prisma/rls/roles.sql >/dev/null
psql -q -v ON_ERROR_STOP=1 "$FRESH" -f prisma/rls/rls.sql >/dev/null
dump() { pg_dump -s --no-owner --no-privileges --exclude-table=_prisma_migrations "$1" | grep -v -e '^--' -e '^\\\(un\)\?restrict' | sed '/^$/d' | sort; }
diff <(dump "$FRESH") <(dump "$REF") && echo "OK: esquema das migrations == $REF"
