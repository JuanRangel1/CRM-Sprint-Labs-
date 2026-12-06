export type TxType = 'INCOME' | 'EXPENSE';
export type TxStatus = 'PENDING' | 'PAID' | 'CANCELED';

export interface TxLite {
  type: TxType;
  status: TxStatus;
  amountCents: number;
  category: string;
  dueDate: Date;
}

export interface Summary {
  receivedCents: number; // receitas pagas
  toReceiveCents: number; // receitas pendentes
  paidCents: number; // despesas pagas
  toPayCents: number; // despesas pendentes
  balanceCents: number; // realizado: recebido - pago
  projectedCents: number; // realizado + a receber - a pagar
  byCategory: { type: TxType; category: string; totalCents: number }[];
  daily: { date: string; incomeCents: number; expenseCents: number }[];
}

/** Cancelados não entram em nenhum total. Tudo em centavos inteiros. */
export function summarize(txs: TxLite[]): Summary {
  let receivedCents = 0;
  let toReceiveCents = 0;
  let paidCents = 0;
  let toPayCents = 0;
  const cats = new Map<string, { type: TxType; category: string; totalCents: number }>();
  const days = new Map<string, { date: string; incomeCents: number; expenseCents: number }>();

  for (const t of txs) {
    if (t.status === 'CANCELED') continue;

    if (t.type === 'INCOME') {
      if (t.status === 'PAID') receivedCents += t.amountCents;
      else toReceiveCents += t.amountCents;
    } else if (t.status === 'PAID') paidCents += t.amountCents;
    else toPayCents += t.amountCents;

    const ck = `${t.type}:${t.category}`;
    const c = cats.get(ck) ?? { type: t.type, category: t.category, totalCents: 0 };
    c.totalCents += t.amountCents;
    cats.set(ck, c);

    const date = t.dueDate.toISOString().slice(0, 10);
    const d = days.get(date) ?? { date, incomeCents: 0, expenseCents: 0 };
    if (t.type === 'INCOME') d.incomeCents += t.amountCents;
    else d.expenseCents += t.amountCents;
    days.set(date, d);
  }

  return {
    receivedCents,
    toReceiveCents,
    paidCents,
    toPayCents,
    balanceCents: receivedCents - paidCents,
    projectedCents: receivedCents - paidCents + toReceiveCents - toPayCents,
    byCategory: [...cats.values()].sort((a, b) => b.totalCents - a.totalCents),
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** "2026-11" → [início, fim) em UTC (as datas de vencimento são guardadas como DATE/UTC). */
export function parseMonth(month: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new Error('Mês inválido; use AAAA-MM');
  const year = Number(m[1]);
  const mon = Number(m[2]);
  return { start: new Date(Date.UTC(year, mon - 1, 1)), end: new Date(Date.UTC(year, mon, 1)) };
}

export interface CurrentTx {
  status: TxStatus;
}
export interface UpdateLike {
  status?: TxStatus;
  amountCents?: number;
  dueDate?: string;
  description?: string;
  category?: string;
  paymentMethod?: string;
}

/**
 * Trilha financeira: lançamento pago não tem valor/vencimento alterados
 * (estorno = cancelar e lançar de novo); cancelado é definitivo; pago não
 * volta a pendente. Retorna a mensagem de erro ou null se válido.
 */
export function validateUpdate(current: CurrentTx, dto: UpdateLike): string | null {
  if (current.status === 'CANCELED') return 'Lançamento cancelado não pode ser alterado';

  if (dto.status && dto.status !== current.status) {
    const allowed: Record<TxStatus, TxStatus[]> = {
      PENDING: ['PAID', 'CANCELED'],
      PAID: ['CANCELED'],
      CANCELED: [],
    };
    if (!allowed[current.status].includes(dto.status)) {
      return `Não é possível mudar de ${current.status} para ${dto.status}`;
    }
  }

  if (current.status === 'PAID' && (dto.amountCents !== undefined || dto.dueDate !== undefined)) {
    return 'Lançamento pago não pode ter valor ou vencimento alterados; cancele e lance novamente';
  }
  return null;
}
