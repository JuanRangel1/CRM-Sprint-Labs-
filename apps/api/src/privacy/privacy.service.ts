import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantUser } from '../common/auth-user';
import { Permission } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';

/**
 * LGPD (arts. 18 e 16): acesso aos dados do titular e anonimização.
 * - Exportação inclui prontuário SÓ para quem também tem medical_records:read.
 * - Anonimização remove os dados pessoais, mas preserva prontuário e lançamentos
 *   financeiros (guarda obrigatória por lei), agora sem vínculo com identidade.
 */
@Injectable()
export class PrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  async export(user: TenantUser & { permissions?: Set<string> }, patientId: string, canReadRecords: boolean, ip?: string) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, clinicId: user.clinicId } });
      if (!patient) throw new NotFoundException('Paciente não encontrado');

      // sequencial de propósito: uma transação usa uma única conexão e o pg não aceita queries concorrentes nela
      const appointments = await tx.appointment.findMany({
        where: { patientId, clinicId: user.clinicId },
        orderBy: { startsAt: 'asc' },
        select: { id: true, startsAt: true, endsAt: true, status: true, reason: true, notes: true, professional: { select: { name: true } } },
      });
      const transactions = await tx.financialTransaction.findMany({
        where: { patientId, clinicId: user.clinicId },
        orderBy: { dueDate: 'asc' },
        select: { id: true, type: true, description: true, amountCents: true, dueDate: true, status: true, paidAt: true },
      });
      const stockUsage = (
        await tx.stockMovement.findMany({
          where: { patientId, clinicId: user.clinicId },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true, delta: true, item: { select: { name: true, unit: true } }, batch: { select: { lotCode: true, expiresAt: true } } },
        })
      ).map((m) => ({ date: m.createdAt, item: m.item.name, unit: m.item.unit, quantity: -m.delta, lotCode: m.batch?.lotCode ?? null, expiresAt: m.batch?.expiresAt ?? null }));
      const records = canReadRecords
        ? await tx.medicalRecordEntry.findMany({ where: { patientId, clinicId: user.clinicId }, orderBy: { createdAt: 'asc' } })
        : null;
      const attachments = canReadRecords
        ? await tx.recordAttachment.findMany({
            where: { patientId, clinicId: user.clinicId },
            orderBy: { createdAt: 'asc' },
            select: { id: true, fileName: true, mimeType: true, sizeBytes: true, description: true, createdAt: true }, // só metadados; os arquivos são baixados à parte
          })
        : null;

      await tx.auditLog.create({
        data: {
          clinicId: user.clinicId,
          userId: user.id,
          action: 'privacy.export',
          entity: 'Patient',
          entityId: patientId,
          ipAddress: ip,
          metadata: { includedRecords: canReadRecords },
        },
      });

      return {
        exportedAt: new Date().toISOString(),
        patient,
        appointments,
        transactions,
        stockUsage, // material recebido (lote e validade)
        attachments, // metadados dos anexos (null = sem autorização)
        records, // null = sem autorização para prontuário
        recordsIncluded: canReadRecords,
      };
    });
  }

  async anonymize(user: TenantUser, patientId: string, reason: string, ip?: string) {
    await this.prisma.tenantTx(user.clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, clinicId: user.clinicId }, select: { id: true, anonymizedAt: true } });
      if (!patient) throw new NotFoundException('Paciente não encontrado');
      if (patient.anonymizedAt) throw new ConflictException('Paciente já anonimizado');

      await tx.patient.updateMany({
        where: { id: patientId, clinicId: user.clinicId },
        data: {
          name: 'Paciente anonimizado',
          document: null,
          birthDate: null,
          gender: null,
          email: null,
          phone: null,
          addressLine: null,
          city: null,
          state: null,
          zipCode: null,
          notes: null,
          insuranceId: null,
          insuranceCardNumber: null,
          messagingConsent: false,
          messagingConsentAt: null,
          active: false,
          anonymizedAt: new Date(),
        },
      });
      // texto livre das consultas pode conter dados pessoais
      await tx.appointment.updateMany({ where: { patientId, clinicId: user.clinicId }, data: { reason: null, notes: null } });

      await tx.auditLog.create({
        data: { clinicId: user.clinicId, userId: user.id, action: 'privacy.anonymize', entity: 'Patient', entityId: patientId, ipAddress: ip, metadata: { reason } },
      });
    });
  }
}
