-- Opt-out recebido por SMS/WhatsApp ("SAIR"): a mensagem traz só o telefone, sem clínica.
-- A função percorre as clínicas, abre o contexto de RLS de cada uma (set_config local) e revoga
-- o consentimento dos pacientes com aquele celular, auditando cada revogação.
-- SECURITY DEFINER: executa com os privilégios do dono, mas só faz isso e nada mais.
CREATE OR REPLACE FUNCTION revoke_messaging_consent_by_phone(mobile text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c record;
  p record;
  total integer := 0;
BEGIN
  IF mobile IS NULL OR mobile !~ '^[0-9]{11}$' THEN
    RETURN 0;
  END IF;
  FOR c IN SELECT id FROM clinics LOOP
    PERFORM set_config('app.clinic_id', c.id, true);
    FOR p IN
      SELECT id FROM patients
       WHERE "clinicId" = c.id
         AND "messagingConsent" = true
         AND right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 11) = mobile
         FOR UPDATE
    LOOP
      UPDATE patients SET "messagingConsent" = false, "messagingConsentAt" = NULL WHERE id = p.id AND "clinicId" = c.id;
      INSERT INTO audit_logs (id, "clinicId", action, entity, "entityId", metadata, "createdAt")
      VALUES (gen_random_uuid()::text, c.id, 'patient.messaging_consent_changed', 'Patient', p.id,
              '{"granted": false, "via": "inbound_opt_out"}'::jsonb, (now() AT TIME ZONE 'UTC'));
      total := total + 1;
    END LOOP;
  END LOOP;
  PERFORM set_config('app.clinic_id', '', true);
  RETURN total;
END $$;

REVOKE ALL ON FUNCTION revoke_messaging_consent_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION revoke_messaging_consent_by_phone(text) TO crm_app, crm_worker;
