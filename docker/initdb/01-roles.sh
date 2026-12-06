#!/bin/sh
# Roda UMA vez, na primeira inicialização do volume do Postgres (docker-entrypoint-initdb.d).
# Cria os papéis de execução com senhas vindas do ambiente (nunca fixas):
#   crm_app    - API. Sujeita à RLS (NOBYPASSRLS): a segunda barreira de isolamento entre clínicas.
#   crm_worker - worker. BYPASSRLS, porque varre todas as clínicas (lembretes, avisos de estoque).
# O dono (POSTGRES_USER) só roda as migrations. As tabelas criadas por ele já nascem com os privilégios abaixo.
set -eu
: "${CRM_APP_PASSWORD:?defina CRM_APP_PASSWORD}"
: "${CRM_WORKER_PASSWORD:?defina CRM_WORKER_PASSWORD}"

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v app_pw="$CRM_APP_PASSWORD" -v worker_pw="$CRM_WORKER_PASSWORD" <<'SQL'
CREATE ROLE crm_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOBYPASSRLS;
CREATE ROLE crm_worker LOGIN PASSWORD :'worker_pw' NOSUPERUSER BYPASSRLS;
GRANT USAGE ON SCHEMA public TO crm_app, crm_worker;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO crm_app, crm_worker;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO crm_app, crm_worker;
SQL
