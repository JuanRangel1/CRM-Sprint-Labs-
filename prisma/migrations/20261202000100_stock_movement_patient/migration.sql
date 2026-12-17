ALTER TABLE "stock_movements" ADD COLUMN "patientId" TEXT;
CREATE INDEX "stock_movements_clinicId_patientId_idx" ON "stock_movements"("clinicId", "patientId");
CREATE INDEX "stock_movements_batchId_idx" ON "stock_movements"("batchId");
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
