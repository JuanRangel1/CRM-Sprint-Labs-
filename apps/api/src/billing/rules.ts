export type ClaimStatus = 'DRAFT' | 'SUBMITTED' | 'PAID' | 'DENIED' | 'CANCELED';

/** Transições permitidas. PAID e CANCELED são finais; DENIED pode ser reenviada (recurso de glosa). */
export const CLAIM_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  DRAFT: ['SUBMITTED', 'CANCELED'],
  SUBMITTED: ['PAID', 'DENIED', 'CANCELED'],
  DENIED: ['SUBMITTED'],
  PAID: [],
  CANCELED: [],
};

export function canTransition(from: ClaimStatus, to: ClaimStatus): boolean {
  return CLAIM_TRANSITIONS[from].includes(to);
}

/** Competência (yyyy-mm) a partir de uma data yyyy-mm-dd. */
export function competenceOf(dateIso: string): string {
  return dateIso.slice(0, 7);
}

/** Glosa = o que foi cobrado e não pago. Só existe para guia paga (parcial) ou negada (tudo). */
export function glosaCents(status: ClaimStatus, amountCents: number, paidAmountCents: number | null): number {
  if (status === 'PAID') return amountCents - (paidAmountCents ?? 0);
  if (status === 'DENIED') return amountCents;
  return 0;
}
