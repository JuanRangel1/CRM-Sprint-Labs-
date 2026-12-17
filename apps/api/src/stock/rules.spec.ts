import { addDaysISO, daysBetween, isExpired, planFefo, todayInZone } from './rules';

const T = '2026-11-29';
const b = (id: string, quantity: number, expiresAt: string | null) => ({ id, quantity, expiresAt });

describe('datas', () => {
  it('vence só a partir do dia seguinte à validade', () => {
    expect(isExpired('2026-11-29', T)).toBe(false);
    expect(isExpired('2026-11-28', T)).toBe(true);
    expect(isExpired(null, T)).toBe(false);
  });
  it('hoje respeita o fuso (23:30 em São Paulo ainda é o mesmo dia)', () => {
    const now = new Date('2026-11-30T02:30:00Z'); // 23:30 de 29/11 em SP
    expect(todayInZone('America/Sao_Paulo', now)).toBe('2026-11-29');
    expect(todayInZone('UTC', now)).toBe('2026-11-30');
  });
  it('soma dias e calcula diferença, inclusive na virada de mês/ano', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2026-11-29', 30)).toBe('2026-12-29');
    expect(daysBetween('2026-11-29', '2026-12-04')).toBe(5);
  });
});

describe('planFefo', () => {
  it('consome primeiro o lote que vence antes, e continua no seguinte', () => {
    const r = planFefo([b('B', 10, '2027-02-01'), b('A', 3, '2027-01-01')], 0, 5, T);
    expect(r).toEqual({ ok: true, parts: [{ batchId: 'A', quantity: 3 }, { batchId: 'B', quantity: 2 }] });
  });
  it('nunca consome lote vencido, mesmo que seja o único com saldo', () => {
    expect(planFefo([b('V', 10, '2026-11-01')], 0, 1, T)).toEqual({ ok: false, available: 0 });
    const r = planFefo([b('V', 10, '2026-11-01'), b('A', 2, '2027-01-01')], 0, 2, T);
    expect(r).toEqual({ ok: true, parts: [{ batchId: 'A', quantity: 2 }] });
  });
  it('lote sem validade vem depois dos com validade; saldo sem lote por último', () => {
    const r = planFefo([b('N', 4, null), b('A', 1, '2027-01-01')], 5, 8, T);
    expect(r).toEqual({ ok: true, parts: [{ batchId: 'A', quantity: 1 }, { batchId: 'N', quantity: 4 }, { batchId: null, quantity: 3 }] });
  });
  it('lote que vence hoje ainda pode sair', () => {
    expect(planFefo([b('H', 2, T)], 0, 2, T).ok).toBe(true);
  });
  it('quantidade acima do disponível (não vencido) é recusada informando o disponível', () => {
    expect(planFefo([b('A', 2, '2027-01-01'), b('V', 9, '2026-01-01')], 1, 4, T)).toEqual({ ok: false, available: 3 });
  });
  it('a soma das partes é sempre a quantidade pedida', () => {
    const r = planFefo([b('A', 7, '2027-01-01'), b('B', 7, '2027-02-01')], 7, 20, T);
    expect(r.ok && r.parts.reduce((s, p) => s + p.quantity, 0)).toBe(20);
  });
});
