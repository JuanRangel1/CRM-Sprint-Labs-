import { PlanTier } from '@prisma/client';

/** Recursos medidos por plano. `storageBytes` soma o tamanho dos anexos do prontuário. */
export type PlanResource = 'users' | 'professionals' | 'patients' | 'storageBytes';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** `null` = ilimitado. Valores de lançamento; ajuste aqui, em um único lugar. */
export const PLAN_LIMITS: Record<PlanTier, Record<PlanResource, number | null>> = {
  TRIAL: { users: 5, professionals: 3, patients: 100, storageBytes: 200 * MB },
  STARTER: { users: 5, professionals: 5, patients: 1_000, storageBytes: 2 * GB },
  PRO: { users: 20, professionals: 30, patients: 20_000, storageBytes: 20 * GB },
  ENTERPRISE: { users: null, professionals: null, patients: null, storageBytes: null },
};

export const RESOURCE_LABEL: Record<PlanResource, string> = {
  users: 'usuários',
  professionals: 'profissionais',
  patients: 'pacientes',
  storageBytes: 'armazenamento de anexos',
};

export function limitsFor(plan: PlanTier): Record<PlanResource, number | null> {
  return PLAN_LIMITS[plan];
}

/** O período de teste só importa no plano TRIAL; sem data de fim, não expira. */
export function isTrialExpired(plan: PlanTier, trialEndsAt: Date | null, now: Date = new Date()): boolean {
  return plan === 'TRIAL' && trialEndsAt !== null && trialEndsAt.getTime() <= now.getTime();
}

export type LimitCheck =
  | { ok: true }
  | { ok: false; code: 'TRIAL_EXPIRED' }
  | { ok: false; code: 'PLAN_LIMIT'; limit: number };

/**
 * Regra pura: pode somar `adding` ao uso atual de `resource`?
 * Teste vencido bloqueia toda criação; o limite é inclusivo (usar exatamente o limite é permitido).
 */
export function checkLimit(input: {
  plan: PlanTier;
  trialEndsAt: Date | null;
  resource: PlanResource;
  used: number;
  adding: number;
  now?: Date;
}): LimitCheck {
  if (isTrialExpired(input.plan, input.trialEndsAt, input.now)) return { ok: false, code: 'TRIAL_EXPIRED' };
  const limit = limitsFor(input.plan)[input.resource];
  if (limit !== null && input.used + input.adding > limit) return { ok: false, code: 'PLAN_LIMIT', limit };
  return { ok: true };
}
