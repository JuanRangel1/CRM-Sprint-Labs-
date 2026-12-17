import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { AuditQueryDto } from './audit.dto';

/** Somente leitura. Sempre filtrado pela clínica do usuário (audit_logs não tem RLS). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: TenantUser, q: AuditQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 30;
    const where: Prisma.AuditLogWhereInput = {
      clinicId: user.clinicId,
      ...(q.action ? { action: q.action } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lt: new Date(q.to) } : {}) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.auditLog.count({ where }),
    ]);

    // nomes dos autores e dos pacientes referenciados (sempre da mesma clínica)
    const userIds = [...new Set(rows.map((r) => r.userId).filter((v): v is string => !!v))];
    const patientIds = [...new Set(rows.filter((r) => r.entity === 'Patient' && r.entityId).map((r) => r.entityId as string))];
    const [users, patients] = await Promise.all([
      userIds.length ? this.prisma.user.findMany({ where: { id: { in: userIds }, clinicId: user.clinicId }, select: { id: true, name: true } }) : [],
      patientIds.length ? this.prisma.patient.findMany({ where: { id: { in: patientIds }, clinicId: user.clinicId }, select: { id: true, name: true } }) : [],
    ]);
    const userName = new Map(users.map((u) => [u.id, u.name]));
    const patientName = new Map(patients.map((p) => [p.id, p.name]));

    const items = rows.map((r) => ({
      id: r.id,
      action: r.action,
      createdAt: r.createdAt,
      ipAddress: r.ipAddress,
      userId: r.userId,
      userName: r.userId ? (userName.get(r.userId) ?? null) : null,
      entity: r.entity,
      entityId: r.entityId,
      patientName: r.entity === 'Patient' && r.entityId ? (patientName.get(r.entityId) ?? null) : null,
      metadata: r.metadata,
    }));
    return { items, total, page, pageSize };
  }

  /** Ações já registradas na clínica, para o filtro da tela. */
  async actions(user: TenantUser) {
    const rows = await this.prisma.auditLog.groupBy({ by: ['action'], where: { clinicId: user.clinicId }, orderBy: { action: 'asc' } });
    return rows.map((r) => r.action);
  }
}
