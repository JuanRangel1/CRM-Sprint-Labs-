import { parseMonth, summarize, TxLite, validateUpdate } from './rules';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const tx = (p: Partial<TxLite>): TxLite => ({
  type: 'INCOME',
  status: 'PAID',
  amountCents: 10000,
  category: 'Consultas',
  dueDate: d('2026-11-10'),
  ...p,
});

describe('summarize', () => {
  it('separa realizado, a receber, a pagar e calcula saldo e projeção', () => {
    const s = summarize([
      tx({ amountCents: 30000 }), // recebido
      tx({ status: 'PENDING', amountCents: 20000 }), // a receber
      tx({ type: 'EXPENSE', amountCents: 5000, category: 'Aluguel' }), // pago
      tx({ type: 'EXPENSE', status: 'PENDING', amountCents: 8000, category: 'Insumos' }), // a pagar
    ]);
    expect(s.receivedCents).toBe(30000);
    expect(s.toReceiveCents).toBe(20000);
    expect(s.paidCents).toBe(5000);
    expect(s.toPayCents).toBe(8000);
    expect(s.balanceCents).toBe(25000);
    expect(s.projectedCents).toBe(25000 + 20000 - 8000);
  });

  it('ignora lançamentos cancelados em todos os totais', () => {
    const s = summarize([tx({ amountCents: 99900, status: 'CANCELED' }), tx({ amountCents: 100 })]);
    expect(s.receivedCents).toBe(100);
    expect(s.byCategory).toEqual([{ type: 'INCOME', category: 'Consultas', totalCents: 100 }]);
    expect(s.daily).toHaveLength(1);
  });

  it('soma em centavos inteiros, sem erro de ponto flutuante', () => {
    const s = summarize(Array.from({ length: 10 }, () => tx({ amountCents: 10 })));
    expect(s.receivedCents).toBe(100);
    expect(Number.isInteger(s.receivedCents)).toBe(true);
  });

  it('agrupa por categoria (ordem decrescente) e por dia (ordem crescente)', () => {
    const s = summarize([
      tx({ category: 'Exames', amountCents: 1000, dueDate: d('2026-11-12') }),
      tx({ category: 'Consultas', amountCents: 5000, dueDate: d('2026-11-03') }),
      tx({ category: 'Consultas', amountCents: 2000, dueDate: d('2026-11-03') }),
    ]);
    expect(s.byCategory.map((c) => [c.category, c.totalCents])).toEqual([
      ['Consultas', 7000],
      ['Exames', 1000],
    ]);
    expect(s.daily).toEqual([
      { date: '2026-11-03', incomeCents: 7000, expenseCents: 0 },
      { date: '2026-11-12', incomeCents: 1000, expenseCents: 0 },
    ]);
  });

  it('lista vazia zera tudo', () => {
    const s = summarize([]);
    expect([s.receivedCents, s.paidCents, s.balanceCents, s.projectedCents]).toEqual([0, 0, 0, 0]);
  });
});

describe('parseMonth', () => {
  it('devolve [início, fim) em UTC, inclusive na virada do ano', () => {
    expect(parseMonth('2026-11')).toEqual({ start: d('2026-11-01'), end: d('2026-12-01') });
    expect(parseMonth('2026-12')).toEqual({ start: d('2026-12-01'), end: d('2027-01-01') });
  });
  it('rejeita formatos inválidos', () => {
    for (const bad of ['2026-13', '2026-00', '26-11', '2026/11', '', '2026-1']) {
      expect(() => parseMonth(bad)).toThrow();
    }
  });
});

describe('validateUpdate', () => {
  it('pendente pode ser pago, cancelado e editado', () => {
    expect(validateUpdate({ status: 'PENDING' }, { status: 'PAID' })).toBeNull();
    expect(validateUpdate({ status: 'PENDING' }, { status: 'CANCELED' })).toBeNull();
    expect(validateUpdate({ status: 'PENDING' }, { amountCents: 500, dueDate: '2026-12-01' })).toBeNull();
  });
  it('pago não volta a pendente nem muda valor/vencimento, mas pode ser cancelado (estorno)', () => {
    expect(validateUpdate({ status: 'PAID' }, { status: 'PENDING' })).not.toBeNull();
    expect(validateUpdate({ status: 'PAID' }, { amountCents: 1 })).not.toBeNull();
    expect(validateUpdate({ status: 'PAID' }, { dueDate: '2026-12-01' })).not.toBeNull();
    expect(validateUpdate({ status: 'PAID' }, { status: 'CANCELED' })).toBeNull();
    expect(validateUpdate({ status: 'PAID' }, { description: 'Nova descrição' })).toBeNull();
  });
  it('cancelado é definitivo', () => {
    expect(validateUpdate({ status: 'CANCELED' }, { status: 'PAID' })).not.toBeNull();
    expect(validateUpdate({ status: 'CANCELED' }, { description: 'x' })).not.toBeNull();
  });
});
