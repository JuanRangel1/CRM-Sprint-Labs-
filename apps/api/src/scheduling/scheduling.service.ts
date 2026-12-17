import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AppointmentRangeDto,
  CreateAppointmentDto,
  CreateProfessionalDto,
  UpdateAppointmentDto,
  UpdateProfessionalDto,
} from './scheduling.dto';

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
  ) {}

  // ----------------------------- Profissionais -----------------------------
  listProfessionals(user: TenantUser) {
    return this.prisma.professional.findMany({
      where: { clinicId: user.clinicId, active: true },
      orderBy: { name: 'asc' },
    });
  }

  createProfessional(user: TenantUser, dto: CreateProfessionalDto) {
    return this.plans.withinLimit(user.clinicId, 'professionals', 1, (tx) =>
      tx.professional.create({ data: { ...dto, clinicId: user.clinicId } }),
    );
  }

  async updateProfessional(user: TenantUser, id: string, dto: UpdateProfessionalDto) {
    const result = await this.prisma.professional.updateMany({ where: { id, clinicId: user.clinicId }, data: dto });
    if (result.count === 0) throw new NotFoundException('Profissional não encontrado');
    return this.prisma.professional.findFirstOrThrow({ where: { id, clinicId: user.clinicId } });
  }

  // ------------------------------ Agendamentos ------------------------------
  listAppointments(user: TenantUser, q: AppointmentRangeDto) {
    return this.prisma.appointment.findMany({
      where: {
        clinicId: user.clinicId,
        startsAt: { gte: new Date(q.from), lt: new Date(q.to) },
        ...(q.professionalId ? { professionalId: q.professionalId } : {}),
      },
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        professional: { select: { id: true, name: true, specialty: true, color: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  async createAppointment(user: TenantUser, dto: CreateAppointmentDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.assertRange(startsAt, endsAt);

    // Referências cruzadas: paciente e profissional precisam ser DESTA clínica.
    // Sem esta checagem, um id válido de outra clínica criaria vínculo indevido.
    const [patient, professional] = await Promise.all([
      this.prisma.patient.findFirst({ where: { id: dto.patientId, clinicId: user.clinicId, active: true }, select: { id: true } }),
      this.prisma.professional.findFirst({ where: { id: dto.professionalId, clinicId: user.clinicId, active: true }, select: { id: true } }),
    ]);
    if (!patient) throw new NotFoundException('Paciente não encontrado');
    if (!professional) throw new NotFoundException('Profissional não encontrado');

    await this.assertNoConflict(user.clinicId, dto.professionalId, startsAt, endsAt);

    return this.prisma.appointment.create({
      data: {
        clinicId: user.clinicId,
        patientId: dto.patientId,
        professionalId: dto.professionalId,
        startsAt,
        endsAt,
        reason: dto.reason,
        notes: dto.notes,
      },
    });
  }

  async updateAppointment(user: TenantUser, id: string, dto: UpdateAppointmentDto) {
    const current = await this.prisma.appointment.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!current) throw new NotFoundException('Agendamento não encontrado');

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    const status = dto.status ?? current.status;

    if (dto.startsAt || dto.endsAt) {
      this.assertRange(startsAt, endsAt);
      if (status !== AppointmentStatus.CANCELED) {
        await this.assertNoConflict(user.clinicId, current.professionalId, startsAt, endsAt, id);
      }
    }

    await this.prisma.appointment.updateMany({
      where: { id, clinicId: user.clinicId },
      data: { startsAt, endsAt, status, reason: dto.reason, notes: dto.notes },
    });
    return this.prisma.appointment.findFirstOrThrow({ where: { id, clinicId: user.clinicId } });
  }

  async cancelAppointment(user: TenantUser, id: string) {
    const result = await this.prisma.appointment.updateMany({
      where: { id, clinicId: user.clinicId },
      data: { status: AppointmentStatus.CANCELED },
    });
    if (result.count === 0) throw new NotFoundException('Agendamento não encontrado');
  }

  // -------------------------------- Internos --------------------------------
  private assertRange(startsAt: Date, endsAt: Date) {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      throw new BadRequestException('Datas inválidas');
    }
    if (endsAt <= startsAt) throw new BadRequestException('O término deve ser posterior ao início');
  }

  private async assertNoConflict(clinicId: string, professionalId: string, startsAt: Date, endsAt: Date, ignoreId?: string) {
    const conflict = await this.prisma.appointment.findFirst({
      where: {
        clinicId,
        professionalId,
        id: ignoreId ? { not: ignoreId } : undefined,
        status: { notIn: [AppointmentStatus.CANCELED, AppointmentStatus.NO_SHOW] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true },
    });
    if (conflict) throw new ConflictException('O profissional já possui agendamento neste horário');
  }
}
