import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PlansService } from '../plans/plans.service';
import { toE164BR } from '@crmclinicas/types';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { CreatePatientDto, ListQueryDto, UpdatePatientDto } from './patients.dto';

const INSURANCE_INCLUDE = { insurance: { select: { id: true, name: true } } } as const;

/**
 * Regra de isolamento: TODA consulta/escrita inclui `clinicId: user.clinicId`,
 * onde user.clinicId vem do banco (JwtAuthGuard). Escritas por id usam
 * updateMany/deleteMany com clinicId na cláusula where, para que um id de
 * outra clínica simplesmente não case (resultado: 404).
 */
const PHONE_FOR_CONSENT = 'Para receber lembretes por SMS/WhatsApp, informe um celular válido com DDD';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
  ) {}

  async list(user: TenantUser, q: ListQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const where: Prisma.PatientWhereInput = {
      clinicId: user.clinicId,
      active: true,
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { document: { contains: q.search } },
              { phone: { contains: q.search } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.patient.findMany({ where, include: INSURANCE_INCLUDE, orderBy: { name: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.patient.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(user: TenantUser, id: string) {
    const patient = await this.prisma.patient.findFirst({ where: { id, clinicId: user.clinicId }, include: INSURANCE_INCLUDE });
    if (!patient) throw new NotFoundException('Paciente não encontrado');
    return patient;
  }

  /** O convênio precisa existir NESTA clínica (o id vem do cliente). */
  private async assertInsurance(user: TenantUser, insuranceId?: string | null) {
    if (!insuranceId) return;
    const found = await this.prisma.insurance.findFirst({ where: { id: insuranceId, clinicId: user.clinicId }, select: { id: true } });
    if (!found) throw new NotFoundException('Convênio não encontrado');
  }

  async create(user: TenantUser, dto: CreatePatientDto) {
    await this.assertInsurance(user, dto.insuranceId);
    try {
      if (dto.messagingConsent && !toE164BR(dto.phone)) throw new BadRequestException(PHONE_FOR_CONSENT);
      return await this.plans.withinLimit(user.clinicId, 'patients', 1, async (tx) => {
        const created = await tx.patient.create({
          data: {
            ...dto,
            birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
            messagingConsentAt: dto.messagingConsent ? new Date() : null,
            clinicId: user.clinicId,
          },
          include: INSURANCE_INCLUDE,
        });
        if (dto.messagingConsent) await this.auditConsent(tx, user, created.id, true);
        return created;
      });
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
  }

  async update(user: TenantUser, id: string, dto: UpdatePatientDto) {
    await this.assertInsurance(user, dto.insuranceId);
    const { messagingConsent, ...rest } = dto;
    try {
      await this.prisma.tenantTx(user.clinicId, async (tx) => {
        const current = await tx.patient.findFirst({ where: { id, clinicId: user.clinicId }, select: { messagingConsent: true, phone: true } });
        if (!current) throw new NotFoundException('Paciente não encontrado');

        // Só registra mudança de consentimento quando o valor muda (salvar o formulário de novo não reinicia a data).
        let consent: { messagingConsent: boolean; messagingConsentAt: Date | null } | undefined;
        if (messagingConsent !== undefined && messagingConsent !== current.messagingConsent) {
          const phone = rest.phone !== undefined ? rest.phone : current.phone;
          if (messagingConsent && !toE164BR(phone)) throw new BadRequestException(PHONE_FOR_CONSENT);
          consent = { messagingConsent, messagingConsentAt: messagingConsent ? new Date() : null };
        }
        await tx.patient.updateMany({
          where: { id, clinicId: user.clinicId },
          data: { ...rest, ...consent, birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined },
        });
        if (consent) await this.auditConsent(tx, user, id, consent.messagingConsent);
      });
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
    return this.get(user, id);
  }

  private auditConsent(tx: Tx, user: TenantUser, patientId: string, granted: boolean) {
    return tx.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.id, action: 'patient.messaging_consent_changed', entity: 'Patient', entityId: patientId, metadata: { granted } },
    });
  }

  /** Exclusão lógica: preserva histórico de agendamentos. */
  async remove(user: TenantUser, id: string) {
    const result = await this.prisma.patient.updateMany({
      where: { id, clinicId: user.clinicId },
      data: { active: false },
    });
    if (result.count === 0) throw new NotFoundException('Paciente não encontrado');
  }

  private rethrowUnique(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Já existe paciente com este documento nesta clínica');
    }
  }
}
