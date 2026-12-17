import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { AuthService } from '../auth/auth.service';
import { MailService } from '../auth/mail.service';
import { TenantUser } from '../common/auth-user';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { InviteUserDto, UpdateUserDto } from './users.dto';
import { canAssignRole, canManageUser, checkExtraPermissions, grantablePermissions } from './rules';

const INVITE_TTL_MINUTES = 72 * 60;

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  extraPermissions: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

/**
 * Toda operação é escopada por `clinicId` do usuário autenticado. As regras
 * de hierarquia (rules.ts) impedem escalonamento de privilégio: ninguém
 * atribui ou altera papel igual/superior ao próprio, nem concede permissão
 * extra que não possa conceder.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly plans: PlansService,
  ) {}

  list(actor: TenantUser) {
    return this.prisma.user.findMany({
      where: { clinicId: actor.clinicId },
      select: PUBLIC_FIELDS,
      orderBy: { name: 'asc' },
    });
  }

  async invite(actor: TenantUser, dto: InviteUserDto) {
    if (!canAssignRole(actor.role, dto.role)) {
      throw new ForbiddenException('Você não pode atribuir este papel');
    }
    const extras = dto.extraPermissions ?? [];
    this.assertExtras(actor, extras, []);

    const existing = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (existing) throw new ConflictException('E-mail já cadastrado');

    // A senha inicial é aleatória e descartada: o convidado define a própria
    // senha pelo link enviado por e-mail.
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);

    const user = await this.plans.withinLimit(actor.clinicId, 'users', 1, async (tx) => {
      const created = await tx.user.create({
        data: {
          clinicId: actor.clinicId,
          email: dto.email,
          name: dto.name,
          role: dto.role,
          extraPermissions: extras,
          passwordHash,
        },
        select: PUBLIC_FIELDS,
      });
      if (dto.role === Role.PROFESSIONAL && dto.specialty) {
        await tx.professional.create({
          data: {
            clinicId: actor.clinicId,
            userId: created.id,
            name: dto.name,
            specialty: dto.specialty,
            email: dto.email,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          clinicId: actor.clinicId,
          userId: actor.id,
          action: 'user.invited',
          entity: 'User',
          entityId: created.id,
          metadata: { role: dto.role, extraPermissions: extras },
        },
      });
      return created;
    });

    const clinic = await this.prisma.clinic.findUniqueOrThrow({
      where: { id: actor.clinicId },
      select: { name: true },
    });
    const token = await this.auth.issuePasswordSetupToken(user.id, INVITE_TTL_MINUTES);
    await this.mail.sendInvite(user.email, token, clinic.name);

    return user;
  }

  async update(actor: TenantUser, id: string, dto: UpdateUserDto) {
    const target = await this.prisma.user.findFirst({
      where: { id, clinicId: actor.clinicId },
      select: PUBLIC_FIELDS,
    });
    if (!target) throw new NotFoundException('Usuário não encontrado');

    const isSelf = target.id === actor.id;

    if (isSelf) {
      // Autoedição restrita ao nome: ninguém muda o próprio papel, status
      // ou permissões (evita autoescalonamento e perda do último proprietário).
      if (dto.role !== undefined || dto.status !== undefined || dto.extraPermissions !== undefined) {
        throw new BadRequestException('Você não pode alterar seu próprio papel, status ou permissões');
      }
    } else if (!canManageUser(actor.role, target.role)) {
      throw new ForbiddenException('Você não pode alterar este usuário');
    }

    if (dto.role !== undefined && dto.role !== target.role && !canAssignRole(actor.role, dto.role)) {
      throw new ForbiddenException('Você não pode atribuir este papel');
    }
    if (dto.extraPermissions !== undefined) {
      this.assertExtras(actor, dto.extraPermissions, target.extraPermissions);
    }

    const result = await this.prisma.user.updateMany({
      where: { id, clinicId: actor.clinicId },
      data: {
        name: dto.name,
        role: dto.role,
        status: dto.status,
        extraPermissions: dto.extraPermissions,
      },
    });
    if (result.count === 0) throw new NotFoundException('Usuário não encontrado');

    // Desativado: derruba as sessões. (O JwtAuthGuard já barra o access
    // token, pois recarrega o status do banco a cada requisição.)
    if (dto.status === UserStatus.INACTIVE) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.prisma.auditLog.create({
      data: {
        clinicId: actor.clinicId,
        userId: actor.id,
        action: 'user.updated',
        entity: 'User',
        entityId: id,
        metadata: { changes: { ...dto } },
      },
    });

    return this.prisma.user.findFirstOrThrow({ where: { id, clinicId: actor.clinicId }, select: PUBLIC_FIELDS });
  }

  /**
   * Reenvia o convite (novo link; os anteriores continuam válidos até
   * expirar). Só para quem ainda nunca entrou: depois disso, o caminho é
   * "esqueci minha senha". Mesmas regras de hierarquia da edição.
   */
  async resendInvite(actor: TenantUser, id: string) {
    const target = await this.prisma.user.findFirst({
      where: { id, clinicId: actor.clinicId },
      select: { id: true, email: true, role: true, status: true, lastLoginAt: true },
    });
    if (!target) throw new NotFoundException('Usuário não encontrado');
    if (target.id === actor.id || !canManageUser(actor.role, target.role)) {
      throw new ForbiddenException('Você não pode reenviar o convite deste usuário');
    }
    if (target.status !== UserStatus.ACTIVE) throw new BadRequestException('Usuário inativo');
    if (target.lastLoginAt) throw new BadRequestException('Este usuário já acessou o sistema; use "esqueci minha senha"');

    const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: actor.clinicId }, select: { name: true } });
    const token = await this.auth.issuePasswordSetupToken(target.id, INVITE_TTL_MINUTES);
    await this.mail.sendInvite(target.email, token, clinic.name);
    await this.prisma.auditLog.create({
      data: { clinicId: actor.clinicId, userId: actor.id, action: 'user.invite_resent', entity: 'User', entityId: id },
    });
  }

  private assertExtras(actor: TenantUser, requested: string[], existing: string[]) {
    const check = checkExtraPermissions(requested, existing, grantablePermissions(actor.role, actor.permissions));
    if (check.ok) return;
    if (check.reason === 'unknown') throw new BadRequestException(`Permissão desconhecida: ${check.permission}`);
    throw new ForbiddenException(`Você não pode conceder a permissão ${check.permission}`);
  }
}
