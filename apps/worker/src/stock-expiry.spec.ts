import { isMailJob, type MailJob } from '@crmclinicas/types';
import { addDaysISO, localDateHour, scanStockExpiry, STOCK_LINES_MAX, type StockClinic, type StockExpiryStore, type StockLot } from './stock-expiry';

// 10:00 em São Paulo (13:00Z) em 29/11/2026
const NOW = new Date('2026-11-29T13:00:00Z');
const lot = (itemName: string, lotCode: string, expiresAt: string, quantity = 5): StockLot => ({ itemName, lotCode, quantity, unit: 'un', expiresAt });

class FakeStore implements StockExpiryStore {
  claimed = new Map<string, string>();
  released: string[] = [];
  constructor(
    public clinics: StockClinic[],
    public lots: StockLot[] = [lot('Vacina', 'A', '2026-11-20'), lot('Gel', 'B', '2026-12-10')],
    public recipients: string[] = ['dono@x.com', 'gerente@x.com'],
  ) {}
  async findClinics() {
    return this.clinics;
  }
  async claim(id: string, today: string) {
    if (this.claimed.get(id) === today) return false;
    this.claimed.set(id, today);
    return true;
  }
  async release(id: string) {
    this.released.push(id);
    this.claimed.delete(id);
  }
  async findLots() {
    return this.lots;
  }
  async findRecipients() {
    return this.recipients;
  }
}
const clinic = (over: Partial<StockClinic> = {}): StockClinic => ({ id: 'c1', name: 'Clínica Sol', timeZone: 'America/Sao_Paulo', lastSentOn: null, ...over });

describe('datas e horas locais', () => {
  it('hora e dia no fuso da clínica', () => {
    expect(localDateHour(NOW, 'America/Sao_Paulo')).toEqual({ date: '2026-11-29', hour: 10 });
    expect(localDateHour(new Date('2026-11-30T02:30:00Z'), 'America/Sao_Paulo')).toEqual({ date: '2026-11-29', hour: 23 });
    expect(localDateHour(new Date('2026-11-29T00:00:00Z'), 'UTC')).toEqual({ date: '2026-11-29', hour: 0 }); // meia-noite é 0, não 24
  });
  it('soma dias na virada do ano', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('scanStockExpiry', () => {
  const run = async (store: FakeStore, now = NOW, opts = {}) => {
    const jobs: MailJob[] = [];
    const r = await scanStockExpiry(store, async (j) => void jobs.push(j), now, opts);
    return { r, jobs };
  };

  it('envia um e-mail por destinatário, separando vencidos de a vencer', async () => {
    const { r, jobs } = await run(new FakeStore([clinic()]), NOW, { webUrl: 'https://app.exemplo.com/' });
    expect(r).toMatchObject({ clinics: 1, queued: 2, failed: 0 });
    expect(jobs.map((j) => j.to).sort()).toEqual(['dono@x.com', 'gerente@x.com']);
    const j = jobs[0] as Extract<MailJob, { kind: 'stock-expiry' }>;
    expect(j).toMatchObject({ kind: 'stock-expiry', clinicName: 'Clínica Sol', expiredTotal: 1, expiringTotal: 1, windowDays: 30, stockUrl: 'https://app.exemplo.com/stock' });
    expect(j.expired[0].lotCode).toBe('A');
    expect(j.expiring[0].lotCode).toBe('B');
    expect(jobs.every(isMailJob)).toBe(true);
  });

  it('lote que vence hoje conta como a vencer (ainda utilizável), não como vencido', async () => {
    const { jobs } = await run(new FakeStore([clinic()], [lot('Soro', 'H', '2026-11-29')]));
    const j = jobs[0] as Extract<MailJob, { kind: 'stock-expiry' }>;
    expect([j.expiredTotal, j.expiringTotal]).toEqual([0, 1]);
  });

  it('não envia antes da hora local configurada; envia depois', async () => {
    const early = new Date('2026-11-29T09:00:00Z'); // 06:00 em SP
    const store = new FakeStore([clinic()]);
    expect((await run(store, early)).jobs).toHaveLength(0);
    expect(store.claimed.size).toBe(0); // não gastou a marca do dia
    expect((await run(store, new Date('2026-11-29T10:00:00Z'))).jobs).toHaveLength(2); // 07:00
  });

  it('uma vez por dia: segunda varredura não repete; no dia seguinte volta', async () => {
    const store = new FakeStore([clinic()]);
    expect((await run(store)).jobs).toHaveLength(2);
    expect((await run(store)).jobs).toHaveLength(0);
    expect((await run(store, new Date('2026-11-30T13:00:00Z'))).jobs).toHaveLength(2);
  });

  it('já enviado hoje (lastSentOn) é pulado sem tentar reivindicar', async () => {
    const store = new FakeStore([clinic({ lastSentOn: '2026-11-29' })]);
    const { r, jobs } = await run(store);
    expect(jobs).toHaveLength(0);
    expect(r.skipped).toBe(1);
    expect(store.claimed.size).toBe(0);
  });

  it('cada clínica no seu fuso: 10:00 em SP já passou das 7h, 07:00 UTC+9 ainda é de manhã cedo', async () => {
    const store = new FakeStore([clinic({ id: 'sp' }), clinic({ id: 'tk', timeZone: 'Asia/Tokyo' })]);
    // 13:00Z = 22:00 em Tóquio (dia 29): ambas já passaram das 7h
    expect((await run(store)).r.queued).toBe(4);
    const store2 = new FakeStore([clinic({ id: 'sp' }), clinic({ id: 'tk', timeZone: 'Asia/Tokyo' })]);
    // 21:00Z do dia 28 = 18:00 em SP (já passou) e 06:00 do dia 29 em Tóquio (ainda não)
    const r2 = await run(store2, new Date('2026-11-28T21:00:00Z'));
    expect(r2.jobs).toHaveLength(2);
    expect([...store2.claimed.keys()]).toEqual(['sp']);
  });

  it('limita as linhas, mas informa o total', async () => {
    const many = Array.from({ length: 35 }, (_, i) => lot(`Item ${i}`, `L${i}`, '2026-12-01'));
    const { jobs } = await run(new FakeStore([clinic()], many, ['a@x.com']));
    const j = jobs[0] as Extract<MailJob, { kind: 'stock-expiry' }>;
    expect(j.expiring).toHaveLength(STOCK_LINES_MAX);
    expect(j.expiringTotal).toBe(35);
  });

  it('sem lotes ou sem destinatários, não envia', async () => {
    expect((await run(new FakeStore([clinic()], []))).jobs).toHaveLength(0);
    expect((await run(new FakeStore([clinic()], undefined, []))).jobs).toHaveLength(0);
  });

  it('se a fila falha, a marca é devolvida para tentar de novo e uma clínica não derruba a outra', async () => {
    const store = new FakeStore([clinic({ id: 'ruim' }), clinic({ id: 'boa' })]);
    const jobs: MailJob[] = [];
    let n = 0;
    const r = await scanStockExpiry(store, async (j) => {
      if (n++ === 0) throw new Error('fila fora do ar');
      jobs.push(j);
    }, NOW);
    expect(r).toMatchObject({ failed: 1, queued: 2 });
    expect(store.released).toEqual(['ruim']);
    expect(store.claimed.has('ruim')).toBe(false);
    expect(store.claimed.has('boa')).toBe(true);
  });

  it('payload sem dados de paciente', async () => {
    const { jobs } = await run(new FakeStore([clinic()]));
    expect(Object.keys(jobs[0]).sort()).toEqual(['clinicName', 'expired', 'expiredTotal', 'expiring', 'expiringTotal', 'kind', 'to', 'windowDays']);
  });
});

describe('isMailJob stock-expiry', () => {
  const ok = { kind: 'stock-expiry', to: 'a@b.com', clinicName: 'C', expired: [], expiring: [{ itemName: 'x', lotCode: 'L', quantity: 1, unit: 'un', expiresAt: '2026-12-01' }], expiredTotal: 0, expiringTotal: 1, windowDays: 30 };
  it('aceita o válido e recusa malformados', () => {
    expect(isMailJob(ok)).toBe(true);
    expect(isMailJob({ ...ok, expiring: [{ ...ok.expiring[0], expiresAt: '01/12/2026' }] })).toBe(false);
    expect(isMailJob({ ...ok, expiring: 'x' })).toBe(false);
    expect(isMailJob({ ...ok, expiredTotal: 'muitos' })).toBe(false);
    expect(isMailJob({ ...ok, to: 'sem-arroba' })).toBe(false);
    expect(isMailJob({ ...ok, expired: Array(51).fill(ok.expiring[0]) })).toBe(false);
  });
});
