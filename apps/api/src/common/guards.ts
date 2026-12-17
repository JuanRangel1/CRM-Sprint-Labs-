import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ClinicStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { tenantContext } from '../prisma/tenant-context';
import { env } from '../config/env';
import { AuthUser } from './auth-user';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY, SKIP_TENANT_KEY } from './decorators';
import { effectivePermissions } from './permissions';

export interface AccessTokenPayload {
  sub: string;
}

/**
 * Guard global. Valida o JWT e recarrega o usuário do banco. O clinicId e o
 * papel vêm SEMPRE do banco, nunca do token nem de parâmetros do cliente.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers['authorization'];
    const [scheme, token] = header?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Token ausente');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { secret: env.jwtAccessSecret });
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        clinicId: true,
        role: true,
        email: true,
        name: true,
        status: true,
        extraPermissions: true,
        clinic: { select: { status: true } },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Usuário inativo');
    if (user.clinic && user.clinic.status !== ClinicStatus.ACTIVE) {
      throw new ForbiddenException('Clínica suspensa ou cancelada');
    }

    const authUser: AuthUser = {
      id: user.id,
      clinicId: user.clinicId,
      role: user.role,
      email: user.email,
      name: user.name,
      permissions: effectivePermissions(user.role, user.extraPermissions),
    };
    request.user = authUser;
    // contexto para a RLS do Postgres (o store é criado por tenantContextMiddleware)
    const store = tenantContext.getStore();
    if (store && authUser.clinicId) store.clinicId = authUser.clinicId;
    return true;
  }
}

/**
 * Guard global. Exige clínica vinculada (isolamento) e as permissões
 * declaradas com @RequirePermissions.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const user: AuthUser | undefined = context.switchToHttp().getRequest().user;
    if (!user) throw new UnauthorizedException();

    const skipTenant = this.reflector.getAllAndOverride<boolean>(SKIP_TENANT_KEY, targets);
    if (!skipTenant && !user.clinicId) {
      throw new ForbiddenException('Esta rota exige um usuário vinculado a uma clínica');
    }

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ?? [];
    const missing = required.filter((p) => !user.permissions.has(p));
    if (missing.length) throw new ForbiddenException('Permissão insuficiente');
    return true;
  }
}
