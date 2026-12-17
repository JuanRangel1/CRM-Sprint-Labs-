import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { checkLimit, isTrialExpired, limitsFor, PlanResource, RESOURCE_LABEL } from './plans';

export class PlanLimitException extends HttpException {
  constructor(code: 'TRIAL_EXPIRED' | 'PLAN_LIMIT', resource: PlanResource, limit?: number) {
    const message =
      code === 'TRIAL_EXPIRED'
        ? 'O período de teste terminou. Assine um plano para continuar cadastrando.'
        : `Limite do plano atingido para ${RESOURCE_LABEL[resource]}. Faça upgrade para continuar.`;
    super({ statusCode: HttpStatus.PAYMENT_REQUIRED, error: 'Payment Required', message, code, resource, limit }, HttpStatus.PAYMENT_REQUIRED);
  }
}

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  /** Uso atual de cada recurso. Precisa rodar dentro de uma transação com o contexto da clínica (RLS). */
  async usage(tx: Tx, clinicId: string): Promise<Record<PlanResource, number>> {
    const [users, professionals, patients, storage] = await Promise.all([
      tx.user.count({ where: { clinicId, status: 'ACTIVE' } }),
      tx.professional.count({ where: { clinicId, active: true } }),
      tx.patient.count({ where: { clinicId, active: true } }),
      tx.recordAttachment.aggregate({ where: { clinicId }, _sum: { sizeBytes: true } }),
    ]);
    return { users, professionals, patients, storageBytes: storage._sum.sizeBytes ?? 0 };
  }

  /**
   * Verifica o limite e executa `fn` na MESMA transação, sob um lock consultivo por
   * clínica+recurso: duas criações simultâneas não ultrapassam o limite.
   * Sem plano excedido nem teste vencido, é só uma transação normal da clínica.
   */
  withinLimit<T>(clinicId: string, resource: PlanResource, adding: number, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.tenantTx(clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`plan:${clinicId}:${resource}`}, 0))`;
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { plan: true, trialEndsAt: true } });
      const used = (await this.usage(tx, clinicId))[resource];
      const verdict = checkLimit({ plan: clinic.plan, trialEndsAt: clinic.trialEndsAt, resource, used, adding });
      if (!verdict.ok) throw new PlanLimitException(verdict.code, resource, verdict.code === 'PLAN_LIMIT' ? verdict.limit : undefined);
      return fn(tx);
    });
  }

  /** Visão para a tela "Plano". */
  async overview(clinicId: string) {
    return this.prisma.tenantTx(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { plan: true, trialEndsAt: true } });
      const used = await this.usage(tx, clinicId);
      const limits = limitsFor(clinic.plan);
      return {
        plan: clinic.plan,
        trialEndsAt: clinic.trialEndsAt,
        trialExpired: isTrialExpired(clinic.plan, clinic.trialEndsAt),
        usage: Object.fromEntries(
          (Object.keys(used) as PlanResource[]).map((r) => [r, { used: used[r], limit: limits[r] }]),
        ) as Record<PlanResource, { used: number; limit: number | null }>,
      };
    });
  }
}
