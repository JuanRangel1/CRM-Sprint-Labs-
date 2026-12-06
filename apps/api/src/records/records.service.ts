import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRecordEntryDto, RecordListQueryDto } from './records.dto';

/**
 * Prontuário. Garantias:
 *  - escopo por clinicId em toda consulta (paciente de outra clínica = 404);
 *  - registros são imutáveis: não há update nem delete; correção = adendo;
 *  - TODA leitura e escrita gera linha em audit_logs (quem, qual paciente, quando).
 */
@Injectable()
export class RecordsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: TenantUser, patientId: string, q: RecordListQueryDto, ipAddress?: string) {
    await this.assertPatient(user, patientId);

    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const where = { clinicId: user.clinicId, patientId };

    const [items, total] = await Promise.all([
      this.prisma.medicalRecordEntry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          content: true,
          amendsId: true,
          appointmentId: true,
          createdAt: true,
          author: { select: { id: true, name: true, role: true } },
        },
      }),
      this.prisma.medicalRecordEntry.count({ where }),
    ]);

    await this.audit(user, 'medical_record.read', patientId, ipAddress, { page, returned: items.length });
    return { items, total, page, pageSize };
  }

  async create(user: TenantUser, patientId: string, dto: CreateRecordEntryDto, ipAddress?: string) {
    await this.assertPatient(user, patientId);

    if (dto.amendsId) {
      // o adendo precisa corrigir um registro do MESMO paciente e da MESMA clínica
      const original = await this.prisma.medicalRecordEntry.findFirst({
        where: { id: dto.amendsId, clinicId: user.clinicId, patientId },
        select: { id: true },
      });
      if (!original) throw new BadRequestException('Registro a ser corrigido não encontrado para este paciente');
    }
    if (dto.appointmentId) {
      const appointment = await this.prisma.appointment.findFirst({
        where: { id: dto.appointmentId, clinicId: user.clinicId, patientId },
        select: { id: true },
      });
      if (!appointment) throw new BadRequestException('Agendamento não encontrado para este paciente');
    }

    const entry = await this.prisma.medicalRecordEntry.create({
      data: {
        clinicId: user.clinicId,
        patientId,
        authorId: user.id,
        title: dto.title,
        content: dto.content,
        amendsId: dto.amendsId,
        appointmentId: dto.appointmentId,
      },
      select: {
        id: true,
        title: true,
        content: true,
        amendsId: true,
        appointmentId: true,
        createdAt: true,
        author: { select: { id: true, name: true, role: true } },
      },
    });

    // o conteúdo clínico NÃO vai para o log; só a referência
    await this.audit(user, 'medical_record.write', patientId, ipAddress, { entryId: entry.id, amendsId: dto.amendsId });
    return entry;
  }

  private async assertPatient(user: TenantUser, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, clinicId: user.clinicId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Paciente não encontrado');
  }

  private audit(user: TenantUser, action: string, patientId: string, ipAddress?: string, metadata?: Record<string, unknown>) {
    return this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.id,
        action,
        entity: 'Patient',
        entityId: patientId,
        ipAddress,
        metadata: metadata as never,
      },
    });
  }
}
