CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'PROFESSIONAL', 'FINANCE');

CREATE TYPE "ClinicType" AS ENUM ('MEDICAL', 'DENTAL', 'DERMATOLOGY', 'PHYSIOTHERAPY', 'PSYCHOLOGY', 'AESTHETICS', 'MULTIDISCIPLINARY');

CREATE TYPE "ClinicStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'CANCELED');

CREATE TYPE "PlanTier" AS ENUM ('TRIAL', 'STARTER', 'PRO', 'ENTERPRISE');

CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE');

CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELED', 'NO_SHOW');

CREATE TYPE "TransactionType" AS ENUM ('INCOME', 'EXPENSE');

CREATE TYPE "TransactionStatus" AS ENUM ('PENDING', 'PAID', 'CANCELED');

CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'HEALTH_PLAN', 'OTHER');

CREATE TABLE "clinics" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "legalName" TEXT,
  "document" TEXT,
  "type" "ClinicType" NOT NULL DEFAULT 'MULTIDISCIPLINARY'::"ClinicType",
  "specialties" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "logoUrl" TEXT,
  "addressLine" TEXT,
  "city" TEXT,
  "state" TEXT,
  "zipCode" TEXT,
  "status" "ClinicStatus" NOT NULL DEFAULT 'ACTIVE'::"ClinicStatus",
  "plan" "PlanTier" NOT NULL DEFAULT 'TRIAL'::"PlanTier",
  "trialEndsAt" TIMESTAMP(3),
  "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  "settings" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "users" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "extraPermissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE'::"UserStatus",
  "failedLogins" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMP(3),
  "lastLoginAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "refresh_tokens" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "userAgent" TEXT,
  "ipAddress" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "replacedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE TABLE "password_reset_tokens" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE TABLE "professionals" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "userId" TEXT,
  "name" TEXT NOT NULL,
  "specialty" TEXT NOT NULL,
  "registryType" TEXT,
  "registryCode" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "color" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "patients" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "document" TEXT,
  "birthDate" TIMESTAMP(3),
  "gender" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "addressLine" TEXT,
  "city" TEXT,
  "state" TEXT,
  "zipCode" TEXT,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "appointments" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "professionalId" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED'::"AppointmentStatus",
  "reason" TEXT,
  "notes" TEXT,
  "reminderSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "medical_record_entries" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "appointmentId" TEXT,
  "amendsId" TEXT,
  "title" TEXT,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE TABLE "financial_transactions" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "type" "TransactionType" NOT NULL,
  "status" "TransactionStatus" NOT NULL DEFAULT 'PENDING'::"TransactionStatus",
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "dueDate" DATE NOT NULL,
  "paidAt" TIMESTAMP(3),
  "paymentMethod" "PaymentMethod",
  "patientId" TEXT,
  "appointmentId" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT,
  "userId" TEXT,
  "action" TEXT NOT NULL,
  "entity" TEXT,
  "entityId" TEXT,
  "metadata" JSONB,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");

CREATE UNIQUE INDEX "professionals_userId_key" ON "professionals"("userId");

CREATE UNIQUE INDEX "patients_clinicId_document_key" ON "patients"("clinicId", "document");

CREATE INDEX "clinics_status_idx" ON "clinics"("status");

CREATE INDEX "users_clinicId_role_idx" ON "users"("clinicId", "role");

CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");

CREATE INDEX "professionals_clinicId_active_idx" ON "professionals"("clinicId", "active");

CREATE INDEX "patients_clinicId_name_idx" ON "patients"("clinicId", "name");

CREATE INDEX "patients_clinicId_phone_idx" ON "patients"("clinicId", "phone");

CREATE INDEX "appointments_clinicId_startsAt_idx" ON "appointments"("clinicId", "startsAt");

CREATE INDEX "appointments_reminderSentAt_startsAt_idx" ON "appointments"("reminderSentAt", "startsAt");

CREATE INDEX "appointments_clinicId_professionalId_startsAt_idx" ON "appointments"("clinicId", "professionalId", "startsAt");

CREATE INDEX "appointments_clinicId_patientId_idx" ON "appointments"("clinicId", "patientId");

CREATE INDEX "medical_record_entries_clinicId_patientId_createdAt_idx" ON "medical_record_entries"("clinicId", "patientId", "createdAt");

CREATE INDEX "financial_transactions_clinicId_dueDate_idx" ON "financial_transactions"("clinicId", "dueDate");

CREATE INDEX "financial_transactions_clinicId_status_dueDate_idx" ON "financial_transactions"("clinicId", "status", "dueDate");

CREATE INDEX "financial_transactions_clinicId_patientId_idx" ON "financial_transactions"("clinicId", "patientId");

CREATE INDEX "audit_logs_clinicId_createdAt_idx" ON "audit_logs"("clinicId", "createdAt");

CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

ALTER TABLE "users" ADD CONSTRAINT "users_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "professionals" ADD CONSTRAINT "professionals_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "professionals" ADD CONSTRAINT "professionals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "patients" ADD CONSTRAINT "patients_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "professionals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "medical_record_entries" ADD CONSTRAINT "medical_record_entries_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "medical_record_entries" ADD CONSTRAINT "medical_record_entries_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "medical_record_entries" ADD CONSTRAINT "medical_record_entries_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "medical_record_entries" ADD CONSTRAINT "medical_record_entries_amendsId_fkey" FOREIGN KEY ("amendsId") REFERENCES "medical_record_entries"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
