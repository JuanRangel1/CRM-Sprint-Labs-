ALTER TABLE "patients" ADD COLUMN "messagingConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "patients" ADD COLUMN "messagingConsentAt" TIMESTAMP(3);
