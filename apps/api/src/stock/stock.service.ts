import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { addDaysISO, daysBetween, isExpired, planFefo, todayInZone } from './rules';
import { CreateMovementDto, CreateStockItemDto, MovementsQueryDto, StockListQueryDto, UpdateStockItemDto } from './stock.dto';

/**
 * Estoque da clínica. O saldo (`quantity`) só muda por movimentação, e cada movimentação gera uma
 * linha imutável no livro-razão. Saída e ajuste rodam numa transação com a linha do item travada
 * (`FOR UPDATE`): duas saídas simultâneas nunca deixam o saldo negativo.
 */
@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: TenantUser, q: StockListQueryDto) {
    const items = await this.prisma.stockItem.findMany({
      where: {
        clinicId: user.clinicId,
        ...(q.includeInactive ? {} : { active: true }),
        ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }] } : {}),
      },
      orderBy: { name: 'asc' },
    });
    // "baixo" = saldo no mínimo ou abaixo, mas só quando há mínimo configurado
    const withFlag = items.map((i) => ({ ...i, low: i.minQuantity > 0 && i.quantity <= i.minQuantity }));
    return q.lowOnly ? withFlag.filter((i) => i.low) : withFlag;
  }

  async create(user: TenantUser, dto: CreateStockItemDto) {
    try {
      return await this.prisma.stockItem.create({ data: { ...dto, clinicId: user.clinicId } });
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
  }

  async update(user: TenantUser, id: string, dto: UpdateStockItemDto) {
    try {
      const res = await this.prisma.stockItem.updateMany({ where: { id, clinicId: user.clinicId }, data: dto });
      if (res.count === 0) throw new NotFoundException('Item não encontrado');
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
    return this.prisma.stockItem.findFirstOrThrow({ where: { id, clinicId: user.clinicId } });
  }

  async move(user: TenantUser, itemId: string, dto: CreateMovementDto) {
    if (dto.type !== 'ADJUST' && dto.quantity < 1) throw new BadRequestException('A quantidade deve ser maior que zero');
    if ((dto.lotCode || dto.expiresAt) && dto.type !== 'IN') throw new BadRequestException('Lote e validade só se informam na entrada');
    if (dto.expiresAt && !dto.lotCode) throw new BadRequestException('Informe o código do lote para registrar a validade');
    if (dto.batchId && dto.type === 'IN') throw new BadRequestException('Na entrada, identifique o lote pelo código (lotCode)');
    if ((dto.patientId || dto.appointmentId) && dto.type !== 'OUT') throw new BadRequestException('Paciente e consulta só se informam na saída');
    if ((dto.patientId || dto.appointmentId) && !user.permissions.has('patients:read')) throw new ForbiddenException('Vincular a um paciente exige permissão de ver pacientes');
    if (dto.expiresAt && Number.isNaN(Date.parse(`${dto.expiresAt}T00:00:00Z`))) throw new BadRequestException('Validade inválida');

    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      // Trava o item: serializa todas as operações (saldo e lotes) sobre ele.
      const rows = await tx.$queryRaw<{ quantity: number; active: boolean }[]>`
        SELECT "quantity", "active" FROM "stock_items" WHERE "id" = ${itemId} AND "clinicId" = ${user.clinicId} FOR UPDATE`;
      const current = rows[0];
      if (!current) throw new NotFoundException('Item não encontrado');
      if (!current.active) throw new ConflictException('Item inativo: reative-o para movimentar');

      let patientId = dto.patientId;
      if (dto.appointmentId) {
        const appt = await tx.appointment.findFirst({ where: { id: dto.appointmentId, clinicId: user.clinicId }, select: { patientId: true } });
        if (!appt) throw new NotFoundException('Consulta não encontrada');
        if (patientId && patientId !== appt.patientId) throw new BadRequestException('A consulta é de outro paciente');
        patientId = appt.patientId; // a consulta define o paciente
      }
      if (patientId) {
        const patient = await tx.patient.findFirst({ where: { id: patientId, clinicId: user.clinicId }, select: { active: true, anonymizedAt: true } });
        if (!patient) throw new NotFoundException('Paciente não encontrado');
        if (patient.anonymizedAt) throw new ConflictException('Paciente anonimizado: não é possível vincular novas saídas');
      }

      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { timezone: true } });
      const today = todayInZone(clinic.timezone);
      const batches = (await tx.stockBatch.findMany({ where: { itemId, clinicId: user.clinicId } })).map((b) => ({
        id: b.id,
        lotCode: b.lotCode,
        quantity: b.quantity,
        expiresAt: b.expiresAt ? b.expiresAt.toISOString().slice(0, 10) : null,
      }));
      const batchSum = batches.reduce((s, b) => s + b.quantity, 0);
      const findBatch = (id: string) => {
        const b = batches.find((x) => x.id === id);
        if (!b) throw new NotFoundException('Lote não encontrado');
        return b;
      };

      // Cada parte vira uma linha no livro-razão (a saída FEFO pode atravessar vários lotes).
      const parts: { batchId: string | null; delta: number; batchQuantityAfter?: number }[] = [];
      let newBatch: { lotCode: string; expiresAt: string | null } | null = null;

      if (dto.type === 'IN') {
        let batchId: string | null = null;
        if (dto.lotCode) {
          if (dto.expiresAt && isExpired(dto.expiresAt, today)) throw new BadRequestException('Não é possível dar entrada em lote já vencido');
          const existing = batches.find((b) => b.lotCode === dto.lotCode);
          if (existing) {
            if (dto.expiresAt && dto.expiresAt !== existing.expiresAt) throw new ConflictException('Este lote já existe com outra validade');
            batchId = existing.id;
          } else {
            newBatch = { lotCode: dto.lotCode, expiresAt: dto.expiresAt ?? null };
          }
        }
        parts.push({ batchId, delta: dto.quantity });
      } else if (dto.type === 'OUT') {
        if (dto.batchId) {
          const b = findBatch(dto.batchId);
          if (b.quantity < dto.quantity) throw new UnprocessableEntityException(`Saldo insuficiente no lote ${b.lotCode}: há ${b.quantity}`);
          parts.push({ batchId: b.id, delta: -dto.quantity });
        } else {
          const plan = planFefo(batches, current.quantity - batchSum, dto.quantity, today);
          if (!plan.ok) {
            throw new UnprocessableEntityException(
              plan.available === current.quantity
                ? `Saldo insuficiente: há ${current.quantity} em estoque`
                : `Saldo insuficiente: há ${plan.available} utilizável (o restante está em lotes vencidos; descarte-os informando o lote)`,
            );
          }
          for (const p of plan.parts) parts.push({ batchId: p.batchId, delta: -p.quantity });
        }
      } else if (dto.batchId) {
        // ADJUST por lote: o saldo contado é o do lote; o item acompanha a diferença.
        const b = findBatch(dto.batchId);
        if (dto.quantity === b.quantity) throw new BadRequestException('O saldo contado é igual ao atual');
        parts.push({ batchId: b.id, delta: dto.quantity - b.quantity });
      } else {
        // ADJUST do item inteiro: não pode ficar abaixo do que já está distribuído em lotes.
        if (dto.quantity < batchSum) throw new UnprocessableEntityException(`O saldo contado (${dto.quantity}) é menor que o total em lotes (${batchSum}). Ajuste por lote.`);
        if (dto.quantity === current.quantity) throw new BadRequestException('O saldo contado é igual ao atual');
        parts.push({ batchId: null, delta: dto.quantity - current.quantity });
      }

      const totalDelta = parts.reduce((s, p) => s + p.delta, 0);
      const itemAfter = current.quantity + totalDelta;
      if (itemAfter < 0) throw new UnprocessableEntityException(`Saldo insuficiente: há ${current.quantity} em estoque`);

      // aplica nos lotes
      if (newBatch) {
        const created = await tx.stockBatch.create({
          data: { clinicId: user.clinicId, itemId, lotCode: newBatch.lotCode, expiresAt: newBatch.expiresAt ? new Date(`${newBatch.expiresAt}T00:00:00Z`) : null, quantity: dto.quantity },
        });
        parts[0].batchId = created.id;
      } else {
        for (const p of parts) {
          if (p.batchId) await tx.stockBatch.updateMany({ where: { id: p.batchId, clinicId: user.clinicId }, data: { quantity: { increment: p.delta } } });
        }
      }
      await tx.stockItem.updateMany({ where: { id: itemId, clinicId: user.clinicId }, data: { quantity: itemAfter } });

      let running = current.quantity;
      const created: Awaited<ReturnType<typeof tx.stockMovement.create>>[] = [];
      for (const p of parts) {
        running += p.delta;
        created.push(
          await tx.stockMovement.create({
            data: { clinicId: user.clinicId, itemId, batchId: p.batchId, patientId: patientId ?? null, appointmentId: dto.appointmentId ?? null, type: dto.type, delta: p.delta, balanceAfter: running, reason: dto.reason?.trim() || null, userId: user.id },
          }),
        );
      }
      // Resposta: a última linha, com a variação TOTAL (a saída FEFO pode ter várias partes).
      return { ...created[created.length - 1], delta: totalDelta, movements: created };
    });
  }

  async batches(user: TenantUser, itemId: string) {
    const item = await this.prisma.stockItem.findFirst({ where: { id: itemId, clinicId: user.clinicId }, select: { id: true } });
    if (!item) throw new NotFoundException('Item não encontrado');
    const [clinic, rows] = await Promise.all([
      this.prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { timezone: true } }),
      this.prisma.stockBatch.findMany({ where: { itemId, clinicId: user.clinicId, quantity: { gt: 0 } } }),
    ]);
    const today = todayInZone(clinic.timezone);
    return rows
      .map((b) => this.view(b, today))
      .sort((a, b) => (a.expiresAt ?? '9999-12-31').localeCompare(b.expiresAt ?? '9999-12-31'));
  }

  async expiring(user: TenantUser, days: number) {
    const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { timezone: true } });
    const today = todayInZone(clinic.timezone);
    const limit = addDaysISO(today, days);
    const rows = await this.prisma.stockBatch.findMany({
      where: { clinicId: user.clinicId, quantity: { gt: 0 }, expiresAt: { lte: new Date(`${limit}T00:00:00Z`) }, item: { active: true } },
      include: { item: { select: { name: true, unit: true } } },
      orderBy: [{ expiresAt: 'asc' }, { lotCode: 'asc' }],
    });
    return rows.map((b) => ({ ...this.view(b, today), itemId: b.itemId, itemName: b.item.name, unit: b.item.unit }));
  }

  private view(b: { id: string; lotCode: string; quantity: number; expiresAt: Date | null }, today: string) {
    const expiresAt = b.expiresAt ? b.expiresAt.toISOString().slice(0, 10) : null;
    return {
      id: b.id,
      lotCode: b.lotCode,
      quantity: b.quantity,
      expiresAt,
      expired: isExpired(expiresAt, today),
      daysLeft: expiresAt ? daysBetween(today, expiresAt) : null,
    };
  }

  async movements(user: TenantUser, itemId: string, q: MovementsQueryDto) {
    const item = await this.prisma.stockItem.findFirst({ where: { id: itemId, clinicId: user.clinicId }, select: { id: true } });
    if (!item) throw new NotFoundException('Item não encontrado');
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 30;
    const where = { clinicId: user.clinicId, itemId };
    const [total, rows] = await Promise.all([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    // autor só pelo nome (nunca e-mail), restrito à clínica
    const ids = [...new Set(rows.map((r) => r.userId).filter((v): v is string => !!v))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids }, clinicId: user.clinicId }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return { total, page, pageSize, items: rows.map((r) => ({ ...r, userName: r.userId ? (names.get(r.userId) ?? null) : null })) };
  }

  /** Quem recebeu material de um lote (recall). Mostra nomes de pacientes: exige stock:read + patients:read e é auditado. */
  async batchUsage(user: TenantUser, batchId: string) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const batch = await tx.stockBatch.findFirst({ where: { id: batchId, clinicId: user.clinicId }, include: { item: { select: { name: true, unit: true } } } });
      if (!batch) throw new NotFoundException('Lote não encontrado');
      const rows = await tx.stockMovement.findMany({
        where: { clinicId: user.clinicId, batchId, patientId: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: { patient: { select: { id: true, name: true, phone: true } } },
      });
      await tx.auditLog.create({
        data: { clinicId: user.clinicId, userId: user.id, action: 'stock.batch_usage_read', entity: 'StockBatch', entityId: batchId, metadata: { rows: rows.length } },
      });
      return {
        batch: { id: batch.id, lotCode: batch.lotCode, expiresAt: batch.expiresAt ? batch.expiresAt.toISOString().slice(0, 10) : null, itemName: batch.item.name, unit: batch.item.unit },
        items: rows.map((r) => ({ movementId: r.id, createdAt: r.createdAt, quantity: -r.delta, patient: r.patient })),
      };
    });
  }

  /** Material recebido por um paciente (lote e validade), para o prontuário e para recalls. */
  async patientUsage(user: TenantUser, patientId: string) {
    return this.prisma.tenantTx(user.clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, clinicId: user.clinicId }, select: { id: true } });
      if (!patient) throw new NotFoundException('Paciente não encontrado');
      const rows = await tx.stockMovement.findMany({
        where: { clinicId: user.clinicId, patientId },
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: { item: { select: { name: true, unit: true } }, batch: { select: { lotCode: true, expiresAt: true } } },
      });
      await tx.auditLog.create({
        data: { clinicId: user.clinicId, userId: user.id, action: 'stock.patient_usage_read', entity: 'Patient', entityId: patientId, metadata: { rows: rows.length } },
      });
      return rows.map((r) => ({
        movementId: r.id,
        appointmentId: r.appointmentId,
        createdAt: r.createdAt,
        itemName: r.item.name,
        unit: r.item.unit,
        quantity: -r.delta,
        lotCode: r.batch?.lotCode ?? null,
        expiresAt: r.batch?.expiresAt ? r.batch.expiresAt.toISOString().slice(0, 10) : null,
      }));
    });
  }

  private rethrowUnique(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Já existe um item com este nome nesta clínica');
    }
  }
}
