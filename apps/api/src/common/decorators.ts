import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { PermissionValue, PLATFORM_MANAGE } from './permissions';
import { AuthUser, TenantUser } from './auth-user';

export const IS_PUBLIC_KEY = 'isPublic';
/** Rota sem autenticação (login, cadastro, recuperação de senha). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
/** Exige TODAS as permissões listadas. */
export const RequirePermissions = (...permissions: (PermissionValue | typeof PLATFORM_MANAGE)[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const SKIP_TENANT_KEY = 'skipTenant';
/** Rota autenticada que não exige clínica (ex.: /auth/me de superadmin). */
export const SkipTenant = () => SetMetadata(SKIP_TENANT_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** Usuário garantidamente vinculado a uma clínica (TenantGuard já validou). */
export const CurrentTenantUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): TenantUser => {
  return ctx.switchToHttp().getRequest().user as TenantUser;
});
