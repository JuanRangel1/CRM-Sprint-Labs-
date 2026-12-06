import { BadRequestException, Injectable } from '@nestjs/common';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { OverviewQueryDto } from './reports.dto';
import { summarizeAppointments } from './rules';

const MAX_DAYS = 366;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(user: TenantUser, q: OverviewQueryDto) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (!(from < to)) throw new BadRequestException('Período inválido');
    if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_DAYS) throw new BadRequestException('Período máximo: 366 dias');

    const clinic = await this.prisma.clinic.findUnique({ where: { id: user.clinicId }, select: { timezone: true } });
    const timeZone = clinic?.timezone ?? 'America/Sao_Paulo';

    const [rows, newPatients, professionals] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { clinicId: user.clinicId, startsAt: { gte: from, lt: to } },
        select: { startsAt: true, status: true, professionalId: true },
        take: 50_000,
      }),
      this.prisma.patient.count({ where: { clinicId: user.clinicId, createdAt: { gte: from, lt: to } } }),
      this.prisma.professional.findMany({ where: { clinicId: user.clinicId }, select: { id: true, name: true } }),
    ]);

    const overview = summarizeAppointments(rows, timeZone);
    const names = new Map(professionals.map((p) => [p.id, p.name]));
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      timeZone,
      newPatients,
      ...overview,
      byProfessional: overview.byProfessional.map((p) => ({ ...p, name: names.get(p.professionalId) ?? '—' })),
    };
  }
}
