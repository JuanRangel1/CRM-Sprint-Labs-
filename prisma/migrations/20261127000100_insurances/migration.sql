CREATE TABLE "insurances" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

ALTER TABLE "patients" ADD COLUMN "insuranceId" TEXT, ADD COLUMN "insuranceCardNumber" TEXT;

CREATE UNIQUE INDEX "insurances_clinicId_name_key" ON "insurances"("clinicId", "name");
CREATE INDEX "patients_clinicId_insuranceId_idx" ON "patients"("clinicId", "insuranceId");

ALTER TABLE "patients" ADD CONSTRAINT "patients_insuranceId_fkey" FOREIGN KEY ("insuranceId") REFERENCES "insurances"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "insurances" ADD CONSTRAINT "insurances_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-Level Security (mesma política das demais tabelas de clínica; ver prisma/rls/rls.sql)
ALTER TABLE "insurances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insurances" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "insurances"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
