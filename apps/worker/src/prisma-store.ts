import { PrismaClient } from '@prisma/client';
import type { ReminderCandidate, ReminderStore } from './reminders';
import type { StockClinic, StockExpiryStore, StockLot } from './stock-expiry';

/** Implementação do ReminderStore sobre o Prisma. Toda a lógica de decisão fica em reminders.ts. */
export function createPrismaStore(prisma: PrismaClient): ReminderStore {
  return {
    async findCandidates(from, to): Promise<ReminderCandidate[]> {
      const rows = await prisma.appointment.findMany({
        where: {
          reminderSentAt: null,
          status: { in: ['SCHEDULED', 'CONFIRMED'] },
          startsAt: { gte: from, lte: to },
          patient: { active: true, OR: [{ email: { not: null } }, { messagingConsent: true, phone: { not: null } }] },
          clinic: { status: 'ACTIVE' },
        },
        orderBy: { startsAt: 'asc' },
        take: 500, // o restante entra na próxima varredura
        select: {
          id: true,
          clinicId: true,
          status: true,
          startsAt: true,
          reminderSentAt: true,
          patient: { select: { name: true, email: true, phone: true, messagingConsent: true } },
          professional: { select: { name: true } },
          clinic: { select: { name: true, timezone: true } },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        clinicId: r.clinicId,
        status: r.status,
        startsAt: r.startsAt,
        reminderSentAt: r.reminderSentAt,
        patientName: r.patient.name,
        patientEmail: r.patient.email,
        patientPhone: r.patient.phone,
        messagingConsent: r.patient.messagingConsent,
        professionalName: r.professional.name,
        clinicName: r.clinic.name,
        timeZone: r.clinic.timezone,
      }));
    },

    async claim(id, at, confirmationTokenHash) {
      const res = await prisma.appointment.updateMany({
        where: { id, reminderSentAt: null },
        data: { reminderSentAt: at, ...(confirmationTokenHash ? { confirmationTokenHash } : {}) },
      });
      return res.count === 1;
    },

    async release(id) {
      await prisma.appointment.updateMany({ where: { id }, data: { reminderSentAt: null, confirmationTokenHash: null } });
    },
  };
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const asDate = (yyyyMmDd: string) => new Date(`${yyyyMmDd}T00:00:00Z`);

/** Implementação do StockExpiryStore sobre o Prisma. A decisão (hora, dia, limites) fica em stock-expiry.ts. */
export function createStockExpiryStore(prisma: PrismaClient): StockExpiryStore {
  return {
    async findClinics(untilDate): Promise<StockClinic[]> {
      const rows = await prisma.clinic.findMany({
        where: {
          status: 'ACTIVE',
          stockAlertsEnabled: true,
          stockBatches: { some: { quantity: { gt: 0 }, expiresAt: { lte: asDate(untilDate) }, item: { active: true } } },
        },
        select: { id: true, name: true, timezone: true, stockAlertSentOn: true },
        take: 1000,
      });
      return rows.map((r) => ({ id: r.id, name: r.name, timeZone: r.timezone, lastSentOn: iso(r.stockAlertSentOn) }));
    },

    async claim(clinicId, today) {
      const res = await prisma.clinic.updateMany({
        where: { id: clinicId, OR: [{ stockAlertSentOn: null }, { stockAlertSentOn: { lt: asDate(today) } }] },
        data: { stockAlertSentOn: asDate(today) },
      });
      return res.count === 1;
    },

    async release(clinicId, today, previous) {
      await prisma.clinic.updateMany({ where: { id: clinicId, stockAlertSentOn: asDate(today) }, data: { stockAlertSentOn: previous ? asDate(previous) : null } });
    },

    async findLots(clinicId, untilDate): Promise<StockLot[]> {
      const rows = await prisma.stockBatch.findMany({
        where: { clinicId, quantity: { gt: 0 }, expiresAt: { lte: asDate(untilDate) }, item: { active: true } },
        orderBy: [{ expiresAt: 'asc' }, { lotCode: 'asc' }],
        take: 500,
        select: { lotCode: true, quantity: true, expiresAt: true, item: { select: { name: true, unit: true } } },
      });
      return rows.map((r) => ({ itemName: r.item.name, lotCode: r.lotCode, quantity: r.quantity, unit: r.item.unit, expiresAt: iso(r.expiresAt) as string }));
    },

    async findRecipients(clinicId) {
      const users = await prisma.user.findMany({
        where: { clinicId, status: 'ACTIVE', stockExpiryEmails: true, role: { in: ['OWNER', 'ADMIN', 'MANAGER'] } },
        select: { email: true },
      });
      return users.map((u) => u.email).filter((e) => e.includes('@'));
    },
  };
}
