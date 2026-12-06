-- Papéis de execução (rode como superusuário/dono; troque as senhas em produção).
-- crm_app: API. Sujeita a RLS (NOBYPASSRLS). crm_worker: varredura de lembretes entre clínicas.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='crm_app') THEN
    CREATE ROLE crm_app LOGIN PASSWORD 'crm_app' NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='crm_worker') THEN
    CREATE ROLE crm_worker LOGIN PASSWORD 'crm_worker' NOSUPERUSER BYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO crm_app, crm_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO crm_app, crm_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO crm_app, crm_worker;
-- Tabelas criadas por migrations futuras (pelo dono que roda este script) já nascem com os privilégios.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO crm_app, crm_worker;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO crm_app, crm_worker;
