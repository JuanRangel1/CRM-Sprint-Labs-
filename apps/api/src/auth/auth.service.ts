import { ForbiddenException, Injectable, Logger, UnauthorizedException, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ClinicStatus, Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { RegisterClinicDto } from './dto';

export interface RequestContext {
  userAgent?: string;
  ipAddress?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

const BCRYPT_ROUNDS = 12;
// hash fictício para igualar o tempo de resposta quando o e-mail não existe
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const newOpaqueToken = () => randomBytes(48).toString('base64url');
const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
  ) {}

  // -------------------------------------------------------------------------
  // Cadastro de clínica + proprietário
  // -------------------------------------------------------------------------
  async registerClinic(dto: RegisterClinicDto, ctx: RequestContext) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.ownerEmail } });
    if (existing) throw new ConflictException('E-mail já cadastrado');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const { clinic, user } = await this.prisma.$transaction(async (tx) => {
      const clinic = await tx.clinic.create({
        data: {
          name: dto.clinicName,
          document: dto.document,
          type: dto.type,
          specialties: dto.specialties ?? [],
          email: dto.clinicEmail,
          phone: dto.phone,
          trialEndsAt: addDays(new Date(), 14),
        },
      });
      const user = await tx.user.create({
        data: {
          clinicId: clinic.id,
          email: dto.ownerEmail,
          name: dto.ownerName,
          passwordHash,
          role: Role.OWNER,
        },
      });
      await tx.auditLog.create({
        data: { clinicId: clinic.id, userId: user.id, action: 'clinic.registered', entity: 'Clinic', entityId: clinic.id, ipAddress: ctx.ipAddress },
      });
      return { clinic, user };
    });

    const tokens = await this.issueTokens(user, ctx);
    return { clinic: { id: clinic.id, name: clinic.name }, user: this.publicUser(user), ...tokens };
  }

  // -------------------------------------------------------------------------
  // Login com bloqueio por tentativas
  // -------------------------------------------------------------------------
  async login(email: string, password: string, ctx: RequestContext) {
    const user = await this.prisma.user.findUnique({ where: { email }, include: { clinic: { select: { status: true } } } });

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.audit(user, 'auth.login_blocked', ctx);
      throw new ForbiddenException('Conta temporariamente bloqueada por excesso de tentativas. Tente novamente mais tarde.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      const locked = await this.registerFailedLogin(user);
      await this.audit(user, 'auth.login_failed', ctx);
      if (locked) await this.audit(user, 'auth.account_locked', ctx);
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (user.status !== UserStatus.ACTIVE) throw new ForbiddenException('Usuário inativo');
    if (user.clinic && user.clinic.status !== ClinicStatus.ACTIVE) throw new ForbiddenException('Clínica suspensa ou cancelada');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    await this.audit(user, 'auth.login', ctx);
    const tokens = await this.issueTokens(user, ctx);
    return { user: this.publicUser(user), ...tokens };
  }

  /**
   * Evento de segurança na trilha da clínica. Nunca grava senha nem o e-mail digitado.
   * Melhor esforço: falha de auditoria não pode derrubar o login. Contas sem clínica
   * (superadmin) ficam de fora porque a trilha é por clínica.
   */
  private async audit(user: Pick<User, 'id' | 'clinicId'>, action: string, ctx: RequestContext) {
    if (!user.clinicId) return;
    try {
      await this.prisma.auditLog.create({
        data: { clinicId: user.clinicId, userId: user.id, action, entity: 'User', entityId: user.id, ipAddress: ctx.ipAddress },
      });
    } catch (e) {
      this.logger.warn(`Falha ao gravar auditoria (${action}): ${(e as Error).message}`);
    }
  }

  /** Devolve true quando esta tentativa causou o bloqueio da conta. */
  private async registerFailedLogin(user: User): Promise<boolean> {
    const failed = user.failedLogins + 1;
    const lock = failed >= env.maxFailedLogins;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: lock ? 0 : failed,
        lockedUntil: lock ? addMinutes(new Date(), env.lockoutMinutes) : user.lockedUntil,
      },
    });
    return lock;
  }

  // -------------------------------------------------------------------------
  // Refresh token com rotação e detecção de reutilização
  // -------------------------------------------------------------------------
  async refresh(refreshToken: string, ctx: RequestContext) {
    const tokenHash = sha256(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!stored) throw new UnauthorizedException('Refresh token inválido');

    // Token já rotacionado/revogado sendo reapresentado: possível roubo.
    // Revoga toda a família de sessões.
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token reutilizado; sessão encerrada');
    }
    if (stored.expiresAt < new Date()) throw new UnauthorizedException('Refresh token expirado');
    if (stored.user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Usuário inativo');

    // Revogação atômica: se duas requisições concorrentes usarem o mesmo
    // token, somente uma vence.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) throw new UnauthorizedException('Refresh token inválido');

    const tokens = await this.issueTokens(stored.user, ctx, stored.familyId, stored.id);
    return tokens;
  }

  async logout(refreshToken: string) {
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!stored) return; // idempotente
    await this.prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // -------------------------------------------------------------------------
  // Sessões
  // -------------------------------------------------------------------------
  async listSessions(userId: string) {
    return this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    // escopo por userId: ninguém revoga sessão de outro usuário
    const session = await this.prisma.refreshToken.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new NotFoundException('Sessão não encontrada');
    await this.prisma.refreshToken.updateMany({
      where: { familyId: session.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // -------------------------------------------------------------------------
  // Recuperação e redefinição de senha
  // -------------------------------------------------------------------------
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Resposta idêntica exista o e-mail ou não (evita enumeração de contas).
    if (!user || user.status !== UserStatus.ACTIVE) return;

    const token = newOpaqueToken();
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: addMinutes(new Date(), env.passwordResetTtlMinutes) },
    });
    // Não aguarda a fila: o tempo de resposta fica igual com e-mail existente
    // ou não, mesmo se o Redis estiver lento ou fora do ar (anti-enumeração).
    // sendPasswordReset nunca rejeita; falhas viram log.
    void this.mail.sendPasswordReset(user.email, token);
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count === 0) throw new BadRequestException('Token inválido ou expirado');

      const updated = await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, failedLogins: 0, lockedUntil: null },
        select: { id: true, clinicId: true },
      });
      if (updated.clinicId) {
        await tx.auditLog.create({
          data: { clinicId: updated.clinicId, userId: updated.id, action: 'auth.password_reset', entity: 'User', entityId: updated.id },
        });
      }
      // encerra todas as sessões após troca de senha
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  /**
   * Gera um token de definição de senha (usado em convites). Só o hash fica
   * no banco; o valor em claro vai apenas para o e-mail do convidado.
   */
  async issuePasswordSetupToken(userId: string, ttlMinutes: number): Promise<string> {
    const token = newOpaqueToken();
    await this.prisma.passwordResetToken.create({
      data: { userId, tokenHash: sha256(token), expiresAt: addMinutes(new Date(), ttlMinutes) },
    });
    return token;
  }

  // -------------------------------------------------------------------------
  // Internos
  // -------------------------------------------------------------------------
  private async issueTokens(user: User, ctx: RequestContext, familyId?: string, replacesId?: string): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id },
      { secret: env.jwtAccessSecret, expiresIn: env.jwtAccessTtl as never },
    );

    const refreshToken = newOpaqueToken();
    const created = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId: familyId ?? randomUUID(),
        tokenHash: sha256(refreshToken),
        userAgent: ctx.userAgent?.slice(0, 255),
        ipAddress: ctx.ipAddress,
        expiresAt: addDays(new Date(), env.refreshTtlDays),
      },
    });
    if (replacesId) {
      await this.prisma.refreshToken.update({ where: { id: replacesId }, data: { replacedBy: created.id } });
    }

    return { accessToken, refreshToken, expiresIn: env.jwtAccessTtl };
  }

  publicUser(user: Pick<User, 'id' | 'name' | 'email' | 'role' | 'clinicId'>) {
    return { id: user.id, name: user.name, email: user.email, role: user.role, clinicId: user.clinicId };
  }
}
