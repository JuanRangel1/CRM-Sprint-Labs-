CREATE TABLE "stock_batches" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "lotCode" TEXT NOT NULL,
  "expiresAt" DATE,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

ALTER TABLE "stock_movements" ADD COLUMN "batchId" TEXT;

CREATE UNIQUE INDEX "stock_batches_itemId_lotCode_key" ON "stock_batches"("itemId", "lotCode");
CREATE INDEX "stock_batches_clinicId_expiresAt_idx" ON "stock_batches"("clinicId", "expiresAt");

ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_quantity_nonneg" CHECK ("quantity" >= 0);
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-Level Security (ver prisma/rls/rls.sql)
ALTER TABLE "stock_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_batches" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "stock_batches"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
