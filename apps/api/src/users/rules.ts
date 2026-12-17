import type { Role } from '@prisma/client';
import { ALL_PERMISSIONS } from '../common/permissions';

/**
 * Hierarquia de papéis dentro de uma clínica. Regra de ouro: ninguém atribui
 * nem altera um papel igual ou superior ao seu (evita escalonamento de
 * privilégio). O proprietário, portanto, só é alterado por ele mesmo.
 */
export const ROLE_RANK: Record<Role, number> = {
  SUPER_ADMIN: 1000,
  OWNER: 100,
  ADMIN: 80,
  MANAGER: 60,
  RECEPTIONIST: 40,
  PROFESSIONAL: 40,
  FINANCE: 40,
};

/** Papéis que podem ser atribuídos a membros da equipe de uma clínica. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (target === 'SUPER_ADMIN') return false;
  return ROLE_RANK[target] < ROLE_RANK[actor];
}

/** Se o ator pode editar/desativar um usuário que hoje tem o papel `target`. */
export function canManageUser(actor: Role, target: Role): boolean {
  if (target === 'SUPER_ADMIN') return false;
  return ROLE_RANK[target] < ROLE_RANK[actor];
}

/**
 * Permissões extras que o ator pode conceder. O proprietário pode autorizar
 * qualquer uma (inclusive prontuário, que nem ele tem por padrão); os demais
 * só concedem o que eles próprios possuem.
 */
export function grantablePermissions(actorRole: Role, actorPermissions: Set<string>): Set<string> {
  if (actorRole === 'OWNER') return new Set<string>(ALL_PERMISSIONS);
  return new Set(actorPermissions);
}

export type ExtraCheck = { ok: true } | { ok: false; reason: 'unknown' | 'not_grantable'; permission: string };

/**
 * Valida a lista final de permissões extras. Permissões que já existiam
 * podem permanecer; só as ADICIONADAS precisam ser concedíveis pelo ator.
 */
export function checkExtraPermissions(
  requested: string[],
  existing: string[],
  grantable: Set<string>,
): ExtraCheck {
  const known = new Set<string>(ALL_PERMISSIONS);
  const had = new Set(existing);
  for (const permission of requested) {
    if (!known.has(permission)) return { ok: false, reason: 'unknown', permission };
    if (!had.has(permission) && !grantable.has(permission)) {
      return { ok: false, reason: 'not_grantable', permission };
    }
  }
  return { ok: true };
}
