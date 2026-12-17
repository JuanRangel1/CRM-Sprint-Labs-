-- Row-Level Security: segunda barreira de isolamento por clínica (idempotente).
-- Política: a linha só é visível/gravável se "clinicId" = current_setting('app.clinic_id').
-- Sem o setting (NULL) => nenhuma linha (default-deny). FORCE aplica também ao dono da tabela.
-- users/clinics/refresh_tokens/password_reset_tokens/audit_logs ficam FORA: a autenticação
-- precisa deles antes de existir um tenant.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patients','professionals','appointments','medical_record_entries','financial_transactions','insurances','record_attachments','stock_items','stock_movements','stock_batches','insurance_claims','claim_batches']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
      WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))$p$, t);
  END LOOP;
END $$;
