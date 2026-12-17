import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInsuranceDto, UpdateInsuranceDto } from './insurances.dto';

/** Convênios da clínica. Nunca são apagados: desativam-se, e os pacientes mantêm o vínculo. */
@Injectable()
export class InsurancesService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: TenantUser, includeInactive: boolean) {
    return this.prisma.insurance.findMany({
      where: { clinicId: user.clinicId, ...(includeInactive ? {} : { active: true }) },
      orderBy: { name: 'asc' },
    });
  }

  async create(user: TenantUser, dto: CreateInsuranceDto) {
    try {
      return await this.prisma.insurance.create({ data: { ...dto, clinicId: user.clinicId } });
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
  }

  async update(user: TenantUser, id: string, dto: UpdateInsuranceDto) {
    try {
      const res = await this.prisma.insurance.updateMany({ where: { id, clinicId: user.clinicId }, data: dto });
      if (res.count === 0) throw new NotFoundException('Convênio não encontrado');
    } catch (e) {
      this.rethrowUnique(e);
      throw e;
    }
    return this.prisma.insurance.findFirstOrThrow({ where: { id, clinicId: user.clinicId } });
  }

  private rethrowUnique(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Já existe um convênio com este nome nesta clínica');
    }
  }
}
