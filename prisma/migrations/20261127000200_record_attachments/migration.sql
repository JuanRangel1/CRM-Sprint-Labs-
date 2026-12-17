CREATE TABLE "record_attachments" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "recordEntryId" TEXT,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "description" TEXT,
  "uploadedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "record_attachments_storageKey_key" ON "record_attachments"("storageKey");
CREATE INDEX "record_attachments_clinicId_patientId_createdAt_idx" ON "record_attachments"("clinicId", "patientId", "createdAt");

ALTER TABLE "record_attachments" ADD CONSTRAINT "record_attachments_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "record_attachments" ADD CONSTRAINT "record_attachments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-Level Security (ver prisma/rls/rls.sql)
ALTER TABLE "record_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "record_attachments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "record_attachments"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
