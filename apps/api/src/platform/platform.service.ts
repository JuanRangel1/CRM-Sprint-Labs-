import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformClinicsQueryDto, UpdatePlatformClinicDto } from './platform.dto';

const SELECT = { id: true, name: true, email: true, status: true, plan: true, trialEndsAt: true, createdAt: true } as const;

/** Operação da plataforma (superadmin): enxerga e administra TODAS as clínicas, sem dados clínicos. */
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
  ) {}

  async list(q: PlatformClinicsQueryDto) {
    const where: Prisma.ClinicWhereInput = {
      ...(q.plan ? { plan: q.plan } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const [total, rows] = await Promise.all([
      this.prisma.clinic.count({ where }),
      this.prisma.clinic.findMany({ where, select: SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    // Contagens só (nunca conteúdo): cada clínica numa transação com o próprio contexto de RLS.
    const items = await Promise.all(
      rows.map(async (c) => ({
        ...c,
        usage: await this.prisma.tenantTx(c.id, (tx) => this.plans.usage(tx, c.id)),
      })),
    );
    return { items, total, page, pageSize };
  }

  async update(actor: AuthUser, id: string, dto: UpdatePlatformClinicDto, ip?: string) {
    if (dto.plan === undefined && dto.status === undefined && dto.trialEndsAt === undefined) {
      throw new BadRequestException('Informe plan, status ou trialEndsAt');
    }
    const before = await this.prisma.clinic.findUnique({ where: { id }, select: SELECT });
    if (!before) throw new NotFoundException('Clínica não encontrada');

    const data: Prisma.ClinicUpdateInput = {
      ...(dto.plan !== undefined ? { plan: dto.plan } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.trialEndsAt !== undefined ? { trialEndsAt: dto.trialEndsAt === null ? null : new Date(dto.trialEndsAt) } : {}),
    };
    const [after] = await this.prisma.$transaction([
      this.prisma.clinic.update({ where: { id }, data, select: SELECT }),
      this.prisma.auditLog.create({
        data: {
          clinicId: id,
          userId: actor.id,
          action: 'platform.clinic_updated',
          entity: 'Clinic',
          entityId: id,
          ipAddress: ip,
          metadata: {
            from: { plan: before.plan, status: before.status, trialEndsAt: before.trialEndsAt },
            to: { plan: dto.plan, status: dto.status, trialEndsAt: dto.trialEndsAt },
          },
        },
      }),
    ]);
    return after;
  }
}
