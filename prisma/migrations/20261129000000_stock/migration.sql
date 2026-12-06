CREATE TYPE "StockMovementType" AS ENUM ('IN', 'OUT', 'ADJUST');

CREATE TABLE "stock_items" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sku" TEXT,
  "unit" TEXT NOT NULL DEFAULT 'un',
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "minQuantity" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "stock_movements" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "type" "StockMovementType" NOT NULL,
  "delta" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "reason" TEXT,
  "userId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stock_items_clinicId_name_key" ON "stock_items"("clinicId", "name");
CREATE INDEX "stock_items_clinicId_active_idx" ON "stock_items"("clinicId", "active");
CREATE INDEX "stock_movements_clinicId_itemId_createdAt_idx" ON "stock_movements"("clinicId", "itemId", "createdAt");

-- Saldo nunca negativo, garantido também pelo banco.
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_quantity_nonneg" CHECK ("quantity" >= 0 AND "minQuantity" >= 0);

ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-Level Security (ver prisma/rls/rls.sql)
ALTER TABLE "stock_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "stock_items"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movements" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "stock_movements"
  USING ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''))
  WITH CHECK ("clinicId" = NULLIF(current_setting('app.clinic_id', true), ''));
