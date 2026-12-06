CREATE TYPE "ClaimStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'PAID', 'DENIED', 'CANCELED');

CREATE TABLE "insurance_claims" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "insuranceId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "appointmentId" TEXT,
  "competence" TEXT NOT NULL,
  "serviceDate" DATE NOT NULL,
  "procedureCode" TEXT,
  "description" TEXT NOT NULL,
  "authorizationNumber" TEXT,
  "amountCents" INTEGER NOT NULL,
  "paidAmountCents" INTEGER,
  "status" "ClaimStatus" NOT NULL DEFAULT 'DRAFT',
  "submittedAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "denialReason" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "insurance_claims_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "insurance_claims_appointmentId_key" ON "insurance_claims"("appointmentId");
CREATE INDEX "insurance_claims_clinicId_competence_status_idx" ON "insurance_claims"("clinicId", "competence", "status");
CREATE INDEX "insurance_claims_clinicId_insuranceId_idx" ON "insurance_claims"("clinicId", "insuranceId");
CREATE INDEX "insurance_claims_clinicId_patientId_idx" ON "insurance_claims"("clinicId", "patientId");

-- Valores coerentes também no banco.
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_amount_pos" CHECK ("amountCents" > 0 AND ("paidAmountCents" IS NULL OR ("paidAmountCents" >= 0 AND "paidAmountCents" <= "amountCents")));

ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_insuranceId_fkey" FOREIGN KEY ("insuranceId") REFERENCES "insurances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Row-Level Security (ver prisma/rls/rls.sql)
ALTER TABLE "insurance_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insurance_claims" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "insurance_claims"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
