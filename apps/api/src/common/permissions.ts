import { Role } from '@prisma/client';

export const Permission = {
  PATIENTS_READ: 'patients:read',
  PATIENTS_CREATE: 'patients:create',
  PATIENTS_UPDATE: 'patients:update',
  PATIENTS_DELETE: 'patients:delete',

  APPOINTMENTS_READ: 'appointments:read',
  APPOINTMENTS_CREATE: 'appointments:create',
  APPOINTMENTS_UPDATE: 'appointments:update',
  APPOINTMENTS_DELETE: 'appointments:delete',

  PROFESSIONALS_READ: 'professionals:read',
  PROFESSIONALS_MANAGE: 'professionals:manage',

  MEDICAL_RECORDS_READ: 'medical_records:read',
  MEDICAL_RECORDS_WRITE: 'medical_records:write',

  FINANCE_READ: 'finance:read',
  FINANCE_WRITE: 'finance:write',
  REPORTS_READ: 'reports:read',

  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',

  CLINIC_READ: 'clinic:read',
  CLINIC_MANAGE: 'clinic:manage',

  INSURANCES_READ: 'insurances:read',
  INSURANCES_MANAGE: 'insurances:manage',

  STOCK_READ: 'stock:read',
  STOCK_MANAGE: 'stock:manage',

  // LGPD: exportar dados de um titular e anonimizá-lo
  PRIVACY_MANAGE: 'privacy:manage',

  // Trilha de auditoria da clínica (quem leu/gravou prontuário, exportou dados…)
  AUDIT_READ: 'audit:read',
} as const;

/**
 * Operação da PLATAFORMA (todas as clínicas). Fica FORA de `Permission`/`ALL_PERMISSIONS` de propósito:
 * nenhum papel de clínica a recebe e ela não pode ser concedida como permissão extra.
 */
export const PLATFORM_MANAGE = 'platform:manage' as const;

export type PermissionValue = (typeof Permission)[keyof typeof Permission];

export const ALL_PERMISSIONS = Object.values(Permission) as PermissionValue[];

const P = Permission;

/**
 * Permissões base por papel. Prontuário (medical_records:*) só é concedido
 * por padrão a profissionais; para os demais papéis, só via extraPermissions
 * (autorização específica), exatamente como pede o briefing.
 */
export const ROLE_PERMISSIONS: Record<Role, PermissionValue[]> = {
  // Superadmin opera a plataforma, não os dados de uma clínica.
  SUPER_ADMIN: [],  // as permissões de plataforma são acrescentadas em effectivePermissions
  OWNER: ALL_PERMISSIONS.filter((p) => p !== P.MEDICAL_RECORDS_READ && p !== P.MEDICAL_RECORDS_WRITE),
  ADMIN: ALL_PERMISSIONS.filter(
    (p) => p !== P.CLINIC_MANAGE && p !== P.MEDICAL_RECORDS_READ && p !== P.MEDICAL_RECORDS_WRITE,
  ),
  MANAGER: [
    P.PATIENTS_READ,
    P.PATIENTS_CREATE,
    P.PATIENTS_UPDATE,
    P.PATIENTS_DELETE,
    P.APPOINTMENTS_READ,
    P.APPOINTMENTS_CREATE,
    P.APPOINTMENTS_UPDATE,
    P.APPOINTMENTS_DELETE,
    P.PROFESSIONALS_READ,
    P.PROFESSIONALS_MANAGE,
    P.REPORTS_READ,
    P.INSURANCES_READ,
    P.INSURANCES_MANAGE,
    P.STOCK_READ,
    P.STOCK_MANAGE,
    P.USERS_READ,
    P.CLINIC_READ,
  ],
  RECEPTIONIST: [
    P.PATIENTS_READ,
    P.PATIENTS_CREATE,
    P.PATIENTS_UPDATE,
    P.APPOINTMENTS_READ,
    P.APPOINTMENTS_CREATE,
    P.APPOINTMENTS_UPDATE,
    P.PROFESSIONALS_READ,
    P.INSURANCES_READ,
    P.STOCK_READ,
    P.CLINIC_READ,
  ],
  PROFESSIONAL: [
    P.PATIENTS_READ,
    P.APPOINTMENTS_READ,
    P.APPOINTMENTS_UPDATE,
    P.PROFESSIONALS_READ,
    P.MEDICAL_RECORDS_READ,
    P.MEDICAL_RECORDS_WRITE,
    P.INSURANCES_READ,
    P.STOCK_READ,
    P.CLINIC_READ,
  ],
  FINANCE: [
    P.FINANCE_READ,
    P.FINANCE_WRITE,
    P.REPORTS_READ,
    P.PATIENTS_READ,
    P.APPOINTMENTS_READ,
    P.INSURANCES_READ,
    P.CLINIC_READ,
  ],
};

export function effectivePermissions(role: Role, extra: string[] = []): Set<string> {
  const set = new Set<string>([...ROLE_PERMISSIONS[role], ...extra.filter((e) => (ALL_PERMISSIONS as string[]).includes(e))]);
  if (role === 'SUPER_ADMIN') set.add(PLATFORM_MANAGE);
  return set;
}
