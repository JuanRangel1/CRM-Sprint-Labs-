CREATE TABLE "claim_batches" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "insuranceId" TEXT NOT NULL,
  "competence" TEXT NOT NULL,
  "protocol" TEXT,
  "claimsCount" INTEGER NOT NULL,
  "totalCents" INTEGER NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "claim_batches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "claim_batches_clinicId_competence_idx" ON "claim_batches"("clinicId", "competence");
ALTER TABLE "claim_batches" ADD CONSTRAINT "claim_batches_counts_pos" CHECK ("claimsCount" > 0 AND "totalCents" > 0);
ALTER TABLE "claim_batches" ADD CONSTRAINT "claim_batches_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "claim_batches" ADD CONSTRAINT "claim_batches_insuranceId_fkey" FOREIGN KEY ("insuranceId") REFERENCES "insurances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "insurance_claims" ADD COLUMN "batchId" TEXT;
CREATE INDEX "insurance_claims_batchId_idx" ON "insurance_claims"("batchId");
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "claim_batches"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Row-Level Security (ver prisma/rls/rls.sql)
ALTER TABLE "claim_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "claim_batches" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "claim_batches"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
