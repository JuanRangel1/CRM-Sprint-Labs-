import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { BatchListQueryDto, ClaimListQueryDto, CreateBatchDto, UpdateBatchDto, ClaimSummaryQueryDto, CreateClaimDto, TransitionClaimDto, UpdateClaimDto } from './billing.dto';
import { centsToDecimalBR, toCsv } from './csv';
import { canTransition, ClaimStatus, competenceOf, glosaCents } from './rules';

const INCLUDE = { insurance: { select: { id: true, name: true } }, patient: { select: { id: true, name: true } } } as const;
const asDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/**
 * Faturamento por convênio: controle interno das guias (rascunho → enviada → paga/negada).
 * NÃO gera o XML TISS da ANS; é o registro do que foi cobrado, pago e glosado.
 */
@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: TenantUser, dto: CreateClaimDto) {
    try {
      return await this.prisma.tenantTx(user.clinicId, async (tx) => {
        const insurance = await tx.insurance.findFirst({ where: { id: dto.insuranceId, clinicId: user.clinicId }, select: { active: true } });
        if (!insurance) throw new NotFoundException('Convênio não encontrado');
        if (!insurance.active) throw new ConflictException('Convênio inativo');
        const patient = await tx.patient.findFirst({ where: { id: dto.patientId, clinicId: user.clinicId }, select: { insuranceId: true, anonymizedAt: true } });
        if (!patient) throw new NotFoundException('Paciente não encontrado');
        if (patient.anonymizedAt) throw new ConflictException('Paciente anonimizado');
        if (patient.insuranceId !== dto.insuranceId) throw new UnprocessableEntityException('O paciente não está vinculado a este convênio');
        if (dto.appointmentId) {
          const appt = await tx.appointment.findFirst({ where: { id: dto.appointmentId, clinicId: user.clinicId, patientId: dto.patientId }, select: { status: true } });
          if (!appt) throw new NotFoundException('Consulta não encontrada para este paciente');
          if (appt.status === 'CANCELED') throw new UnprocessableEntityException('Consulta cancelada não gera guia');
        }
        const claim = await tx.insuranceClaim.create({
          data: {
            clinicId: user.clinicId,
            insuranceId: dto.insuranceId,
            patientId: dto.patientId,
            appointmentId: dto.appointmentId ?? null,
            serviceDate: asDate(dto.serviceDate),
            competence: competenceOf(dto.serviceDate),
            description: dto.description,
            procedureCode: dto.procedureCode || null,
            authorizationNumber: dto.authorizationNumber || null,
            amountCents: dto.amountCents,
            createdById: user.id,
          },
          include: INCLUDE,
        });
        await this.audit(tx, user, 'billing.claim_created', claim.id, { amountCents: claim.amountCents, competence: claim.competence });
        return this.view(claim);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Esta consulta já tem uma guia');
      throw e;
    }
  }

  async list(user: TenantUser, q: ClaimListQueryDto) {
    const where: Prisma.InsuranceClaimWhereInput = {
      clinicId: user.clinicId,
      ...(q.competence ? { competence: q.competence } : {}),
      ...(q.insuranceId ? { insuranceId: q.insuranceId } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const [total, rows] = await Promise.all([
      this.prisma.insuranceClaim.count({ where }),
      this.prisma.insuranceClaim.findMany({ where, include: INCLUDE, orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page, pageSize, items: rows.map((r) => this.view(r)) };
  }

  async update(user: TenantUser, id: string, dto: UpdateClaimDto) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const data: Prisma.InsuranceClaimUpdateManyMutationInput = {
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.procedureCode !== undefined ? { procedureCode: dto.procedureCode || null } : {}),
        ...(dto.authorizationNumber !== undefined ? { authorizationNumber: dto.authorizationNumber || null } : {}),
        ...(dto.amountCents !== undefined ? { amountCents: dto.amountCents } : {}),
        ...(dto.serviceDate ? { serviceDate: asDate(dto.serviceDate), competence: competenceOf(dto.serviceDate) } : {}),
      };
      if (!Object.keys(data).length) throw new BadRequestException('Nada para alterar');
      // condicional ao status: duas edições/envios simultâneos não se atropelam
      const res = await tx.insuranceClaim.updateMany({ where: { id, clinicId: user.clinicId, status: 'DRAFT' }, data });
      if (res.count === 0) return this.explainMiss(tx, user, id, 'Só é possível editar guias em rascunho');
      await this.audit(tx, user, 'billing.claim_updated', id, { fields: Object.keys(dto) });
      return this.view(await tx.insuranceClaim.findFirstOrThrow({ where: { id, clinicId: user.clinicId }, include: INCLUDE }));
    });
  }

  async transition(user: TenantUser, id: string, dto: TransitionClaimDto) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const claim = await tx.insuranceClaim.findFirst({ where: { id, clinicId: user.clinicId }, select: { status: true, amountCents: true } });
      if (!claim) throw new NotFoundException('Guia não encontrada');
      const from = claim.status as ClaimStatus;
      if (!canTransition(from, dto.to)) throw new ConflictException(`Não é possível mudar de ${from} para ${dto.to}`);

      const now = new Date();
      const data: Prisma.InsuranceClaimUpdateManyMutationInput = { status: dto.to };
      const meta: Record<string, unknown> = { from, to: dto.to };
      if (dto.to === 'SUBMITTED') {
        data.submittedAt = now;
        data.resolvedAt = null;
        data.denialReason = null;
      } else if (dto.to === 'PAID') {
        if (dto.paidAmountCents === undefined) throw new BadRequestException('Informe o valor pago');
        if (dto.paidAmountCents > claim.amountCents) throw new UnprocessableEntityException('O valor pago não pode ser maior que o cobrado');
        data.paidAmountCents = dto.paidAmountCents;
        data.resolvedAt = now;
        meta.paidAmountCents = dto.paidAmountCents;
        meta.glosaCents = claim.amountCents - dto.paidAmountCents;
      } else if (dto.to === 'DENIED') {
        if (!dto.denialReason) throw new BadRequestException('Informe o motivo da negativa');
        data.denialReason = dto.denialReason;
        data.resolvedAt = now;
        meta.denialReason = dto.denialReason;
      }
      if (dto.to !== 'PAID' && dto.paidAmountCents !== undefined) throw new BadRequestException('O valor pago só se informa ao marcar como paga');
      if (dto.to !== 'DENIED' && dto.denialReason !== undefined) throw new BadRequestException('O motivo só se informa ao marcar como negada');

      const res = await tx.insuranceClaim.updateMany({ where: { id, clinicId: user.clinicId, status: from }, data });
      if (res.count === 0) throw new ConflictException('A guia foi alterada por outra pessoa; recarregue');
      await this.audit(tx, user, `billing.claim_${dto.to.toLowerCase()}`, id, meta);
      return this.view(await tx.insuranceClaim.findFirstOrThrow({ where: { id, clinicId: user.clinicId }, include: INCLUDE }));
    });
  }

  /** CSV das guias de uma competência (abre no Excel brasileiro). Contém nomes de pacientes: a exportação é auditada. */
  async exportCsv(user: TenantUser, q: ClaimSummaryQueryDto & { insuranceId?: string }) {
    const rows = await this.prisma.insuranceClaim.findMany({
      where: { clinicId: user.clinicId, competence: q.competence, ...(q.insuranceId ? { insuranceId: q.insuranceId } : {}) },
      include: INCLUDE,
      orderBy: [{ insurance: { name: 'asc' } }, { serviceDate: 'asc' }, { createdAt: 'asc' }],
      take: 5000,
    });
    await this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.id, action: 'billing.claims_exported', entity: 'InsuranceClaim', metadata: { competence: q.competence, rows: rows.length, insuranceId: q.insuranceId ?? null } },
    });
    const LABEL: Record<string, string> = { DRAFT: 'Rascunho', SUBMITTED: 'Enviada', PAID: 'Paga', DENIED: 'Negada', CANCELED: 'Cancelada' };
    const csv = toCsv(
      ['Competência', 'Convênio', 'Paciente', 'Data do atendimento', 'Descrição', 'Código TUSS', 'Autorização', 'Situação', 'Valor cobrado', 'Valor pago', 'Glosa', 'Motivo da negativa'],
      rows.map((r) => [
        r.competence,
        r.insurance.name,
        r.patient.name,
        r.serviceDate.toISOString().slice(0, 10),
        r.description,
        r.procedureCode,
        r.authorizationNumber,
        LABEL[r.status],
        { raw: centsToDecimalBR(r.amountCents) },
        r.paidAmountCents == null ? '' : { raw: centsToDecimalBR(r.paidAmountCents) },
        { raw: centsToDecimalBR(glosaCents(r.status as ClaimStatus, r.amountCents, r.paidAmountCents)) },
        r.denialReason,
      ]),
    );
    return { csv, truncated: rows.length === 5000 };
  }

  /** Envia de uma vez todas as guias em rascunho de um convênio/competência, agrupadas num lote. */
  async createBatch(user: TenantUser, dto: CreateBatchDto) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const insurance = await tx.insurance.findFirst({ where: { id: dto.insuranceId, clinicId: user.clinicId }, select: { id: true } });
      if (!insurance) throw new NotFoundException('Convênio não encontrado');
      // trava as guias candidatas: dois lotes simultâneos não pegam a mesma guia
      const locked = await tx.$queryRaw<{ id: string; amountCents: number }[]>`
        SELECT "id", "amountCents" FROM "insurance_claims"
         WHERE "clinicId" = ${user.clinicId} AND "insuranceId" = ${dto.insuranceId} AND "competence" = ${dto.competence}
           AND "status" = 'DRAFT' AND "batchId" IS NULL
         FOR UPDATE`;
      if (!locked.length) throw new ConflictException('Nenhuma guia em rascunho para este convênio e competência');
      const total = locked.reduce((t, c) => t + c.amountCents, 0);
      const batch = await tx.claimBatch.create({
        data: { clinicId: user.clinicId, insuranceId: dto.insuranceId, competence: dto.competence, claimsCount: locked.length, totalCents: total, createdById: user.id },
      });
      await tx.insuranceClaim.updateMany({
        where: { clinicId: user.clinicId, id: { in: locked.map((c) => c.id) }, status: 'DRAFT' },
        data: { status: 'SUBMITTED', submittedAt: new Date(), batchId: batch.id },
      });
      await this.audit(tx, user, 'billing.batch_created', batch.id, { insuranceId: dto.insuranceId, competence: dto.competence, claims: locked.length, totalCents: total });
      return batch;
    });
  }

  async listBatches(user: TenantUser, q: BatchListQueryDto) {
    return this.prisma.claimBatch.findMany({
      where: { clinicId: user.clinicId, ...(q.competence ? { competence: q.competence } : {}) },
      include: { insurance: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async setBatchProtocol(user: TenantUser, id: string, dto: UpdateBatchDto) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const res = await tx.claimBatch.updateMany({ where: { id, clinicId: user.clinicId }, data: { protocol: dto.protocol } });
      if (res.count === 0) throw new NotFoundException('Lote não encontrado');
      await this.audit(tx, user, 'billing.batch_protocol_set', id, { protocol: dto.protocol });
      return tx.claimBatch.findFirstOrThrow({ where: { id, clinicId: user.clinicId }, include: { insurance: { select: { id: true, name: true } } } });
    });
  }

  /** Por convênio, na competência: quanto foi cobrado, pago, glosado e está em aberto. */
  async summary(user: TenantUser, q: ClaimSummaryQueryDto) {
    const rows = await this.prisma.insuranceClaim.groupBy({
      by: ['insuranceId', 'status'],
      where: { clinicId: user.clinicId, competence: q.competence },
      _count: { _all: true },
      _sum: { amountCents: true, paidAmountCents: true },
    });
    const names = new Map(
      (await this.prisma.insurance.findMany({ where: { clinicId: user.clinicId, id: { in: [...new Set(rows.map((r) => r.insuranceId))] } }, select: { id: true, name: true } })).map((i) => [i.id, i.name]),
    );
    const byIns = new Map<string, { insuranceId: string; insuranceName: string; claims: number; billedCents: number; paidCents: number; glosaCents: number; openCents: number }>();
    for (const r of rows) {
      if (r.status === 'CANCELED') continue;
      const e = byIns.get(r.insuranceId) ?? { insuranceId: r.insuranceId, insuranceName: names.get(r.insuranceId) ?? '', claims: 0, billedCents: 0, paidCents: 0, glosaCents: 0, openCents: 0 };
      const amount = r._sum.amountCents ?? 0;
      e.claims += r._count._all;
      e.billedCents += amount;
      if (r.status === 'PAID') {
        e.paidCents += r._sum.paidAmountCents ?? 0;
        e.glosaCents += glosaCents('PAID', amount, r._sum.paidAmountCents ?? 0);
      } else if (r.status === 'DENIED') e.glosaCents += amount;
      else e.openCents += amount; // rascunho ou enviada, ainda sem resposta
      byIns.set(r.insuranceId, e);
    }
    const items = [...byIns.values()].sort((a, b) => a.insuranceName.localeCompare(b.insuranceName));
    const total = items.reduce((t, i) => ({ claims: t.claims + i.claims, billedCents: t.billedCents + i.billedCents, paidCents: t.paidCents + i.paidCents, glosaCents: t.glosaCents + i.glosaCents, openCents: t.openCents + i.openCents }), { claims: 0, billedCents: 0, paidCents: 0, glosaCents: 0, openCents: 0 });
    return { competence: q.competence, total, items };
  }

  private async explainMiss(tx: Tx, user: TenantUser, id: string, msg: string): Promise<never> {
    const exists = await tx.insuranceClaim.findFirst({ where: { id, clinicId: user.clinicId }, select: { id: true } });
    if (!exists) throw new NotFoundException('Guia não encontrada');
    throw new ConflictException(msg);
  }

  private audit(tx: Tx, user: TenantUser, action: string, entityId: string, metadata: Record<string, unknown>) {
    return tx.auditLog.create({ data: { clinicId: user.clinicId, userId: user.id, action, entity: 'InsuranceClaim', entityId, metadata: metadata as Prisma.InputJsonValue } });
  }

  private view<T extends { serviceDate: Date; status: string; amountCents: number; paidAmountCents: number | null }>(c: T) {
    return { ...c, serviceDate: c.serviceDate.toISOString().slice(0, 10), glosaCents: glosaCents(c.status as ClaimStatus, c.amountCents, c.paidAmountCents) };
  }
}
