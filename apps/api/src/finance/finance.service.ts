import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TransactionStatus } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto, SummaryQueryDto, TransactionListQueryDto, UpdateTransactionDto } from './finance.dto';
import { parseMonth, summarize, validateUpdate } from './rules';

const SELECT = {
  id: true,
  type: true,
  status: true,
  description: true,
  category: true,
  amountCents: true,
  dueDate: true,
  paidAt: true,
  paymentMethod: true,
  patient: { select: { id: true, name: true } },
  createdAt: true,
} as const;

/**
 * Todas as consultas incluem clinicId do usuário autenticado. Lançamentos
 * nunca são apagados (cancelam-se) e toda mudança vai para o log de auditoria.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: TenantUser, q: TransactionListQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const where: Prisma.FinancialTransactionWhereInput = { clinicId: user.clinicId };
    if (q.month) {
      const { start, end } = parseMonth(q.month);
      where.dueDate = { gte: start, lt: end };
    }
    if (q.type) where.type = q.type;
    if (q.status) where.status = q.status;

    const [items, total] = await Promise.all([
      this.prisma.financialTransaction.findMany({
        where,
        select: SELECT,
        orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.financialTransaction.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async summary(user: TenantUser, q: SummaryQueryDto) {
    const { start, end } = parseMonth(q.month);
    const rows = await this.prisma.financialTransaction.findMany({
      where: { clinicId: user.clinicId, dueDate: { gte: start, lt: end } },
      select: { type: true, status: true, amountCents: true, category: true, dueDate: true },
    });
    return { month: q.month, ...summarize(rows) };
  }

  async create(user: TenantUser, dto: CreateTransactionDto) {
    // vínculos precisam ser DESTA clínica
    if (dto.patientId) {
      const p = await this.prisma.patient.findFirst({ where: { id: dto.patientId, clinicId: user.clinicId }, select: { id: true } });
      if (!p) throw new BadRequestException('Paciente não encontrado');
    }
    if (dto.appointmentId) {
      const a = await this.prisma.appointment.findFirst({
        where: { id: dto.appointmentId, clinicId: user.clinicId },
        select: { id: true, patientId: true },
      });
      if (!a) throw new BadRequestException('Agendamento não encontrado');
      if (dto.patientId && dto.patientId !== a.patientId) {
        throw new BadRequestException('O agendamento pertence a outro paciente');
      }
    }

    const paid = dto.status === 'PAID';
    const created = await this.prisma.financialTransaction.create({
      data: {
        clinicId: user.clinicId,
        createdById: user.id,
        type: dto.type,
        status: paid ? TransactionStatus.PAID : TransactionStatus.PENDING,
        description: dto.description,
        category: dto.category,
        amountCents: dto.amountCents,
        dueDate: new Date(dto.dueDate),
        paidAt: paid ? new Date() : null,
        paymentMethod: dto.paymentMethod,
        patientId: dto.patientId,
        appointmentId: dto.appointmentId,
      },
      select: SELECT,
    });
    await this.audit(user, 'finance.created', created.id, { type: dto.type, amountCents: dto.amountCents });
    return created;
  }

  async update(user: TenantUser, id: string, dto: UpdateTransactionDto) {
    const current = await this.prisma.financialTransaction.findFirst({
      where: { id, clinicId: user.clinicId },
      select: { id: true, status: true },
    });
    if (!current) throw new NotFoundException('Lançamento não encontrado');

    const error = validateUpdate(current, dto);
    if (error) throw new BadRequestException(error);

    const becomingPaid = dto.status === 'PAID' && current.status !== 'PAID';
    const result = await this.prisma.financialTransaction.updateMany({
      where: { id, clinicId: user.clinicId },
      data: {
        description: dto.description,
        category: dto.category,
        amountCents: dto.amountCents,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        status: dto.status,
        paymentMethod: dto.paymentMethod,
        paidAt: becomingPaid ? new Date() : undefined,
      },
    });
    if (result.count === 0) throw new NotFoundException('Lançamento não encontrado');

    await this.audit(user, 'finance.updated', id, { changes: { ...dto } });
    return this.prisma.financialTransaction.findFirstOrThrow({ where: { id, clinicId: user.clinicId }, select: SELECT });
  }

  private audit(user: TenantUser, action: string, id: string, metadata: Record<string, unknown>) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.id, action, entity: 'FinancialTransaction', entityId: id, metadata: metadata as never },
    });
  }
}
