import { checkLimit, isTrialExpired, PLAN_LIMITS } from './plans';

const now = new Date('2026-11-28T12:00:00Z');
const past = new Date('2026-11-27T12:00:00Z');
const future = new Date('2026-12-05T12:00:00Z');

describe('isTrialExpired', () => {
  it('só vale para o plano TRIAL', () => {
    expect(isTrialExpired('TRIAL', past, now)).toBe(true);
    expect(isTrialExpired('STARTER', past, now)).toBe(false);
  });
  it('teste em curso ou sem data não expira', () => {
    expect(isTrialExpired('TRIAL', future, now)).toBe(false);
    expect(isTrialExpired('TRIAL', null, now)).toBe(false);
  });
  it('expira exatamente no instante final', () => {
    expect(isTrialExpired('TRIAL', now, now)).toBe(true);
  });
});

describe('checkLimit', () => {
  const base = { plan: 'STARTER' as const, trialEndsAt: null, now };
  it('permite até o limite (inclusivo) e bloqueia acima', () => {
    const limit = PLAN_LIMITS.STARTER.patients!;
    expect(checkLimit({ ...base, resource: 'patients', used: limit - 1, adding: 1 })).toEqual({ ok: true });
    expect(checkLimit({ ...base, resource: 'patients', used: limit, adding: 1 })).toEqual({ ok: false, code: 'PLAN_LIMIT', limit });
  });
  it('considera o tamanho a somar (armazenamento)', () => {
    const limit = PLAN_LIMITS.STARTER.storageBytes!;
    expect(checkLimit({ ...base, resource: 'storageBytes', used: limit - 10, adding: 10 }).ok).toBe(true);
    expect(checkLimit({ ...base, resource: 'storageBytes', used: limit - 10, adding: 11 }).ok).toBe(false);
  });
  it('ENTERPRISE é ilimitado', () => {
    expect(checkLimit({ plan: 'ENTERPRISE', trialEndsAt: null, resource: 'users', used: 1e9, adding: 1, now }).ok).toBe(true);
  });
  it('teste vencido bloqueia mesmo com folga no limite', () => {
    expect(checkLimit({ plan: 'TRIAL', trialEndsAt: past, resource: 'users', used: 0, adding: 1, now })).toEqual({ ok: false, code: 'TRIAL_EXPIRED' });
  });
  it('planos superiores têm limites maiores ou iguais', () => {
    const order = ['TRIAL', 'STARTER', 'PRO', 'ENTERPRISE'] as const;
    for (const r of ['users', 'professionals', 'patients', 'storageBytes'] as const) {
      for (let i = 1; i < order.length; i++) {
        const a = PLAN_LIMITS[order[i - 1]][r];
        const b = PLAN_LIMITS[order[i]][r];
        expect(b === null || (a !== null && b >= a)).toBe(true);
      }
    }
  });
});
