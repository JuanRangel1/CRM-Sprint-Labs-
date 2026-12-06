/** Datas de validade são datas de calendário (yyyy-mm-dd), sem hora, comparadas no fuso da clínica. */
export interface BatchLike {
  id: string;
  quantity: number;
  expiresAt: string | null;
}

/** Hoje (yyyy-mm-dd) no fuso informado. */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Vence a partir do dia seguinte à validade: no próprio dia ainda pode ser usado. */
export function isExpired(expiresAt: string | null, today: string): boolean {
  return expiresAt !== null && expiresAt < today;
}

/** Soma `days` a uma data yyyy-mm-dd (UTC puro, sem efeito de horário de verão). */
export function addDaysISO(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface FefoPart {
  /** `null` = parte do saldo sem lote. */
  batchId: string | null;
  quantity: number;
}

/**
 * Saída automática FEFO (primeiro que vence, primeiro que sai). Lotes vencidos NUNCA são
 * consumidos automaticamente: o descarte é uma saída explícita no lote. Ordem: lotes com validade
 * (mais próxima primeiro), lotes sem validade e, por último, o saldo sem lote.
 */
export function planFefo(
  batches: BatchLike[],
  unbatched: number,
  quantity: number,
  today: string,
): { ok: true; parts: FefoPart[] } | { ok: false; available: number } {
  const usable = batches
    .filter((b) => b.quantity > 0 && !isExpired(b.expiresAt, today))
    .sort((a, b) => {
      if (a.expiresAt === b.expiresAt) return a.id.localeCompare(b.id);
      if (a.expiresAt === null) return 1;
      if (b.expiresAt === null) return -1;
      return a.expiresAt.localeCompare(b.expiresAt);
    });
  const available = usable.reduce((s, b) => s + b.quantity, 0) + Math.max(0, unbatched);
  if (quantity > available) return { ok: false, available };

  const parts: FefoPart[] = [];
  let left = quantity;
  for (const b of usable) {
    if (left === 0) break;
    const take = Math.min(left, b.quantity);
    parts.push({ batchId: b.id, quantity: take });
    left -= take;
  }
  if (left > 0) parts.push({ batchId: null, quantity: left });
  return { ok: true, parts };
}
