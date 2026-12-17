import { dayKey, summarizeAppointments } from './rules';

const TZ = 'America/Sao_Paulo';
const row = (iso: string, status: string, professionalId = 'p1') => ({ startsAt: new Date(iso), status, professionalId });

describe('summarizeAppointments', () => {
  it('lista vazia: zeros e taxas nulas', () => {
    expect(summarizeAppointments([], TZ)).toEqual({ total: 0, byStatus: {}, byDay: [], byProfessional: [], noShowRate: null, cancelRate: null });
  });

  it('agrupa por dia no fuso da clínica (02:00Z de 02/03 ainda é 01/03 em São Paulo)', () => {
    expect(dayKey(new Date('2030-03-02T02:00:00Z'), TZ)).toBe('2030-03-01');
    const o = summarizeAppointments([row('2030-03-02T02:00:00Z', 'SCHEDULED'), row('2030-03-02T15:00:00Z', 'SCHEDULED')], TZ);
    expect(o.byDay).toEqual([{ date: '2030-03-01', count: 1 }, { date: '2030-03-02', count: 1 }]);
  });

  it('canceladas contam só em status e na taxa, não em dia nem profissional', () => {
    const o = summarizeAppointments([row('2030-03-02T15:00:00Z', 'CANCELED'), row('2030-03-02T16:00:00Z', 'COMPLETED', 'p2')], TZ);
    expect(o.total).toBe(2);
    expect(o.byStatus).toEqual({ CANCELED: 1, COMPLETED: 1 });
    expect(o.byDay).toEqual([{ date: '2030-03-02', count: 1 }]);
    expect(o.byProfessional).toEqual([{ professionalId: 'p2', count: 1 }]);
    expect(o.cancelRate).toBe(0.5);
  });

  it('taxa de faltas = faltas / (concluídas + faltas); ignora agendadas', () => {
    const o = summarizeAppointments(
      [row('2030-03-02T15:00:00Z', 'COMPLETED'), row('2030-03-02T16:00:00Z', 'COMPLETED'), row('2030-03-02T17:00:00Z', 'COMPLETED'), row('2030-03-02T18:00:00Z', 'NO_SHOW'), row('2030-03-02T19:00:00Z', 'SCHEDULED')],
      TZ,
    );
    expect(o.noShowRate).toBe(0.25);
  });

  it('profissionais ordenados do mais ao menos atendimentos', () => {
    const o = summarizeAppointments([row('2030-03-02T15:00:00Z', 'COMPLETED', 'a'), row('2030-03-02T16:00:00Z', 'COMPLETED', 'b'), row('2030-03-02T17:00:00Z', 'COMPLETED', 'b')], TZ);
    expect(o.byProfessional.map((p) => p.professionalId)).toEqual(['b', 'a']);
  });
});
