ALTER TABLE "appointments" ADD COLUMN "confirmationTokenHash" TEXT;
CREATE UNIQUE INDEX "appointments_confirmationTokenHash_key" ON "appointments"("confirmationTokenHash");
