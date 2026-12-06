ALTER TABLE "stock_movements" ADD COLUMN "appointmentId" TEXT;
CREATE INDEX "stock_movements_clinicId_appointmentId_idx" ON "stock_movements"("clinicId", "appointmentId");
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
