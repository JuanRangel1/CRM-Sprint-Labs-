import { Role } from '@prisma/client';

/**
 * Usuário autenticado, reconstruído a partir do BANCO a cada requisição
 * (nunca a partir de claims do token além do `sub`). Assim, o clinicId usado
 * em todas as consultas é sempre o vinculado ao usuário no servidor.
 */
export interface AuthUser {
  id: string;
  clinicId: string | null;
  role: Role;
  email: string;
  name: string;
  permissions: Set<string>;
}

export interface TenantUser extends AuthUser {
  clinicId: string;
}
