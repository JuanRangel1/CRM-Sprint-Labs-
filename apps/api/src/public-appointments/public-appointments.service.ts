import { GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { hashConfirmationToken, parseConfirmationToken } from '@crmclinicas/types';
import { PrismaService } from '../prisma/prisma.service';

type Action = 'confirm' | 'cancel';

/**
 * Link de confirmação enviado ao paciente. Sem login: o segredo é o token
 * (32 bytes aleatórios; no banco só o hash). O clinicId embutido no token só
 * serve para abrir o contexto de RLS — sozinho ele não dá acesso a nada.
 * Qualquer token malformado, desconhecido ou de outra clínica responde 404 igual.
 */
@Injectable()
export class PublicAppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async view(token: string) {
    return this.prisma.tenantTx(this.clinicOf(token), async (tx) => {
      const a = await this.find(tx, token);
      return this.present(a);
    });
  }

  async act(token: string, action: Action, ip?: string) {
    const clinicId = this.clinicOf(token);
    return this.prisma.tenantTx(clinicId, async (tx) => {
      const a = await this.find(tx, token);
      if (a.startsAt.getTime() <= Date.now()) throw new GoneException('Este link expirou: a consulta já passou.');

      const target = action === 'confirm' ? 'CONFIRMED' : 'CANCELED';
      const allowedFrom = action === 'confirm' ? ['SCHEDULED'] : ['SCHEDULED', 'CONFIRMED'];

      if (a.status === target) return this.present(a); // idempotente
      if (!allowedFrom.includes(a.status)) {
        throw new GoneException('Esta consulta não pode mais ser alterada por este link. Fale com a clínica.');
      }

      // condição de corrida: só muda se o status ainda for o lido
      const res = await tx.appointment.updateMany({ where: { id: a.id, clinicId, status: a.status }, data: { status: target } });
      if (res.count === 0) throw new GoneException('A consulta foi alterada pela clínica. Atualize a página.');

      await tx.auditLog.create({
        data: {
          clinicId,
          userId: null,
          action: action === 'confirm' ? 'appointment.confirmed_by_patient' : 'appointment.canceled_by_patient',
          entity: 'Appointment',
          entityId: a.id,
          ipAddress: ip,
        },
      });
      return this.present({ ...a, status: target });
    });
  }

  private clinicOf(token: string): string {
    const parsed = parseConfirmationToken(token);
    if (!parsed) throw new NotFoundException('Link inválido');
    return parsed.clinicId;
  }

  private async find(tx: Parameters<Parameters<PrismaService['tenantTx']>[1]>[0], token: string) {
    const { clinicId } = parseConfirmationToken(token)!;
    const a = await tx.appointment.findFirst({
      where: { clinicId, confirmationTokenHash: hashConfirmationToken(token) },
      select: {
        id: true,
        status: true,
        startsAt: true,
        endsAt: true,
        patient: { select: { name: true } },
        professional: { select: { name: true } },
        clinic: { select: { name: true, timezone: true } },
      },
    });
    if (!a) throw new NotFoundException('Link inválido');
    return a;
  }

  /** Só o mínimo necessário: nunca telefone, e-mail, CPF ou observações. */
  private present(a: { status: string; startsAt: Date; endsAt: Date; patient: { name: string }; professional: { name: string }; clinic: { name: string; timezone: string } }) {
    const past = a.startsAt.getTime() <= Date.now();
    return {
      clinicName: a.clinic.name,
      patientFirstName: a.patient.name.split(' ')[0],
      professionalName: a.professional.name,
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      timeZone: a.clinic.timezone,
      status: a.status,
      canConfirm: !past && a.status === 'SCHEDULED',
      canCancel: !past && (a.status === 'SCHEDULED' || a.status === 'CONFIRMED'),
    };
  }
}
