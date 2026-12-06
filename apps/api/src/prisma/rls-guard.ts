import type { PrismaClient } from '@prisma/client';

export interface RoleFlags {
  role: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
}

/** Motivo pelo qual o papel ignora a RLS, ou null se a RLS vale para ele. */
export function rlsBypassReason(r: RoleFlags): string | null {
  if (r.rolsuper) return `o papel "${r.role}" é superusuário e ignora a RLS`;
  if (r.rolbypassrls) return `o papel "${r.role}" tem BYPASSRLS`;
  return null;
}

/**
 * Em produção a API tem de conectar com um papel sujeito à RLS (ex.: crm_app); do contrário a segunda
 * barreira de isolamento entre clínicas não existe. Recusa subir em vez de rodar sem ela.
 */
export async function assertRlsEnforced(prisma: Pick<PrismaClient, '$queryRaw'>): Promise<void> {
  const rows = await prisma.$queryRaw<RoleFlags[]>`SELECT current_user::text AS role, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user`;
  const reason = rows[0] ? rlsBypassReason(rows[0]) : 'não foi possível identificar o papel do banco';
  if (reason) {
    throw new Error(`Banco mal configurado: ${reason}. Use DATABASE_URL com um papel sem BYPASSRLS (ver prisma/rls/roles.sql) e deixe o dono só para as migrations (MIGRATE_DATABASE_URL).`);
  }
}
