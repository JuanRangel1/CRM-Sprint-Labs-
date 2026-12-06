import { canAssignRole, canManageUser, checkExtraPermissions, grantablePermissions, ROLE_RANK } from './rules';

describe('hierarquia de papéis', () => {
  it('proprietário atribui admin, mas nunca outro proprietário nem superadmin', () => {
    expect(canAssignRole('OWNER', 'ADMIN')).toBe(true);
    expect(canAssignRole('OWNER', 'OWNER')).toBe(false);
    expect(canAssignRole('OWNER', 'SUPER_ADMIN')).toBe(false);
  });

  it('admin não cria admin nem proprietário (sem escalonamento lateral)', () => {
    expect(canAssignRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canAssignRole('ADMIN', 'OWNER')).toBe(false);
    expect(canAssignRole('ADMIN', 'MANAGER')).toBe(true);
    expect(canAssignRole('ADMIN', 'RECEPTIONIST')).toBe(true);
  });

  it('papéis operacionais não atribuem nada entre si', () => {
    expect(canAssignRole('RECEPTIONIST', 'FINANCE')).toBe(false);
    expect(canAssignRole('PROFESSIONAL', 'RECEPTIONIST')).toBe(false);
  });

  it('só gerencia usuários de papel inferior; ninguém gerencia o proprietário', () => {
    expect(canManageUser('ADMIN', 'RECEPTIONIST')).toBe(true);
    expect(canManageUser('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageUser('ADMIN', 'OWNER')).toBe(false);
    expect(canManageUser('OWNER', 'OWNER')).toBe(false);
    expect(canManageUser('OWNER', 'SUPER_ADMIN')).toBe(false);
  });

  it('ranking é consistente', () => {
    expect(ROLE_RANK.OWNER).toBeGreaterThan(ROLE_RANK.ADMIN);
    expect(ROLE_RANK.ADMIN).toBeGreaterThan(ROLE_RANK.MANAGER);
    expect(ROLE_RANK.MANAGER).toBeGreaterThan(ROLE_RANK.RECEPTIONIST);
  });
});

describe('permissões extras', () => {
  it('proprietário pode autorizar prontuário mesmo sem tê-lo por padrão', () => {
    const grantable = grantablePermissions('OWNER', new Set(['patients:read']));
    expect(grantable.has('medical_records:read')).toBe(true);
  });

  it('admin só concede o que possui', () => {
    const grantable = grantablePermissions('ADMIN', new Set(['patients:read', 'finance:read']));
    expect(checkExtraPermissions(['finance:read'], [], grantable).ok).toBe(true);
    const r = checkExtraPermissions(['medical_records:read'], [], grantable);
    expect(r).toEqual({ ok: false, reason: 'not_grantable', permission: 'medical_records:read' });
  });

  it('permissão já existente pode permanecer mesmo que o ator não a possa conceder', () => {
    const grantable = grantablePermissions('ADMIN', new Set(['patients:read']));
    expect(checkExtraPermissions(['medical_records:read'], ['medical_records:read'], grantable).ok).toBe(true);
  });

  it('rejeita permissão inexistente', () => {
    const grantable = grantablePermissions('OWNER', new Set());
    expect(checkExtraPermissions(['tudo:tudo'], [], grantable)).toEqual({
      ok: false,
      reason: 'unknown',
      permission: 'tudo:tudo',
    });
  });
});
