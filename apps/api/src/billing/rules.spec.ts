import { canTransition, competenceOf, glosaCents } from './rules';

describe('regras de faturamento', () => {
  it('transições: o que é permitido e o que é final', () => {
    expect(canTransition('DRAFT', 'SUBMITTED')).toBe(true);
    expect(canTransition('DRAFT', 'PAID')).toBe(false); // não paga sem enviar
    expect(canTransition('SUBMITTED', 'PAID')).toBe(true);
    expect(canTransition('SUBMITTED', 'DRAFT')).toBe(false);
    expect(canTransition('DENIED', 'SUBMITTED')).toBe(true); // recurso
    expect(canTransition('DENIED', 'PAID')).toBe(false);
    for (const to of ['DRAFT', 'SUBMITTED', 'PAID', 'DENIED', 'CANCELED'] as const) {
      expect(canTransition('PAID', to)).toBe(false);
      expect(canTransition('CANCELED', to)).toBe(false);
    }
  });
  it('competência é ano-mês da data do atendimento', () => {
    expect(competenceOf('2026-11-30')).toBe('2026-11');
    expect(competenceOf('2027-01-01')).toBe('2027-01');
  });
  it('glosa: parcial na paga, total na negada, zero nas demais', () => {
    expect(glosaCents('PAID', 10_000, 7_500)).toBe(2_500);
    expect(glosaCents('PAID', 10_000, 10_000)).toBe(0);
    expect(glosaCents('DENIED', 10_000, null)).toBe(10_000);
    expect(glosaCents('SUBMITTED', 10_000, null)).toBe(0);
    expect(glosaCents('DRAFT', 10_000, null)).toBe(0);
  });
});
