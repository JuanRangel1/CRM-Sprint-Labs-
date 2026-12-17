import { ALL_PERMISSIONS, effectivePermissions, Permission, PLATFORM_MANAGE } from './permissions';

describe('permissões por papel', () => {
  it('recepcionista cadastra pacientes e agenda, mas não vê financeiro nem prontuário', () => {
    const p = effectivePermissions('RECEPTIONIST' as never);
    expect(p.has(Permission.PATIENTS_CREATE)).toBe(true);
    expect(p.has(Permission.APPOINTMENTS_CREATE)).toBe(true);
    expect(p.has(Permission.FINANCE_READ)).toBe(false);
    expect(p.has(Permission.REPORTS_READ)).toBe(false);
    expect(p.has(Permission.MEDICAL_RECORDS_READ)).toBe(false);
  });

  it('prontuário só para recepcionista com autorização específica (extraPermissions)', () => {
    const p = effectivePermissions('RECEPTIONIST' as never, [Permission.MEDICAL_RECORDS_READ]);
    expect(p.has(Permission.MEDICAL_RECORDS_READ)).toBe(true);
    expect(p.has(Permission.MEDICAL_RECORDS_WRITE)).toBe(false);
  });

  it('ignora permissões extras desconhecidas', () => {
    const p = effectivePermissions('RECEPTIONIST' as never, ['inexistente:tudo']);
    expect(p.has('inexistente:tudo')).toBe(false);
  });

  it('financeiro enxerga financeiro, mas não edita pacientes', () => {
    const p = effectivePermissions('FINANCE' as never);
    expect(p.has(Permission.FINANCE_READ)).toBe(true);
    expect(p.has(Permission.PATIENTS_UPDATE)).toBe(false);
  });

  it('superadmin não tem permissões sobre dados de clínica, só a de plataforma', () => {
    expect([...effectivePermissions('SUPER_ADMIN' as never)]).toEqual([PLATFORM_MANAGE]);
    // permissão extra não amplia o superadmin
    expect(effectivePermissions('SUPER_ADMIN' as never, [Permission.PATIENTS_READ]).has(Permission.PATIENTS_READ)).toBe(true);
  });

  it('a permissão de plataforma não existe para papéis de clínica nem como extra', () => {
    expect((ALL_PERMISSIONS as string[]).includes(PLATFORM_MANAGE)).toBe(false);
    for (const role of ['OWNER', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'PROFESSIONAL', 'FINANCE']) {
      expect(effectivePermissions(role as never, [PLATFORM_MANAGE]).has(PLATFORM_MANAGE)).toBe(false);
    }
  });

  it('apenas o proprietário gerencia a clínica', () => {
    expect(effectivePermissions('OWNER' as never).has(Permission.CLINIC_MANAGE)).toBe(true);
    expect(effectivePermissions('ADMIN' as never).has(Permission.CLINIC_MANAGE)).toBe(false);
  });

  it('convênios: leitura para quem atende, gestão só para proprietário, admin e gerente', () => {
    for (const role of ['OWNER', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'PROFESSIONAL', 'FINANCE']) {
      expect(effectivePermissions(role as never).has(Permission.INSURANCES_READ)).toBe(true);
    }
    for (const role of ['OWNER', 'ADMIN', 'MANAGER']) {
      expect(effectivePermissions(role as never).has(Permission.INSURANCES_MANAGE)).toBe(true);
    }
    for (const role of ['RECEPTIONIST', 'PROFESSIONAL', 'FINANCE']) {
      expect(effectivePermissions(role as never).has(Permission.INSURANCES_MANAGE)).toBe(false);
    }
  });
});
