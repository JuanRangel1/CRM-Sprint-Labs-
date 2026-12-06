/**
 * Integração com Postgres REAL. Só roda com DATABASE_URL e o schema aplicado (inclui stock_*).
 * Cria e remove as próprias clínicas; não trunca nada.
 */
import { parseDatabaseUrl, type MailJob } from '@crmclinicas/types';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { createStockExpiryStore } from './prisma-store';
import { addDaysISO, localDateHour, scanStockExpiry } from './stock-expiry';

const URL = process.env.DATABASE_URL;
const d = URL ? describe : describe.skip;
const asDate = (s: string) => new Date(`${s}T00:00:00Z`);

d('createStockExpiryStore (Postgres real)', () => {
  jest.setTimeout(30_000);
  let prisma: PrismaClient;
  const clinicIds: string[] = [];
  let sol: string;
  let quiet: string;
  let suspended: string;
  const today = () => localDateHour(new Date(), 'America/Sao_Paulo').date;

  beforeAll(async () => {
    const { connectionString, schema } = parseDatabaseUrl(URL);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
    const t = today();
    const mkClinic = async (name: string, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') => {
      const c = await prisma.clinic.create({ data: { name, email: `${name.replace(/\s/g, '').toLowerCase()}-${Date.now()}@example.com`, status } });
      clinicIds.push(c.id);
      return c.id;
    };
    sol = await mkClinic('Estoque Sol');
    quiet = await mkClinic('Estoque Quieta');
    suspended = await mkClinic('Estoque Suspensa', 'SUSPENDED');

    const mkItem = (clinicId: string, name: string, active = true) => prisma.stockItem.create({ data: { clinicId, name, unit: 'un', active } });
    const mkBatch = (clinicId: string, itemId: string, lotCode: string, expiresAt: string | null, quantity: number) =>
      prisma.stockBatch.create({ data: { clinicId, itemId, lotCode, expiresAt: expiresAt ? asDate(expiresAt) : null, quantity } });

    const vacina = await mkItem(sol, 'Vacina');
    const gel = await mkItem(sol, 'Gel');
    const velho = await mkItem(sol, 'Item inativo', false);
    await mkBatch(sol, vacina.id, 'VENCIDO', addDaysISO(t, -3), 4);
    await mkBatch(sol, vacina.id, 'ZERADO', addDaysISO(t, -1), 0); // sem saldo: ignora
    await mkBatch(sol, gel.id, 'PERTO', addDaysISO(t, 10), 7);
    await mkBatch(sol, gel.id, 'LONGE', addDaysISO(t, 90), 7); // fora da janela
    await mkBatch(sol, gel.id, 'SEMVAL', null, 7); // sem validade: ignora
    await mkBatch(sol, velho.id, 'DOINATIVO', addDaysISO(t, -5), 9); // item inativo: ignora

    const longe = await mkItem(quiet, 'Só longe');
    await mkBatch(quiet, longe.id, 'Q1', addDaysISO(t, 200), 3);
    const sItem = await mkItem(suspended, 'Da suspensa');
    await mkBatch(suspended, sItem.id, 'S1', addDaysISO(t, -2), 3);

    const mkUser = (clinicId: string, email: string, role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RECEPTIONIST', status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE') =>
      prisma.user.create({ data: { clinicId, email: `${Date.now()}-${email}`, name: email, role, status, passwordHash: 'x' } });
    await mkUser(sol, 'dono@sol.com', 'OWNER');
    await mkUser(sol, 'gerente@sol.com', 'MANAGER');
    await mkUser(sol, 'recep@sol.com', 'RECEPTIONIST'); // não recebe
    await mkUser(sol, 'saiu@sol.com', 'ADMIN', 'INACTIVE'); // inativo: não recebe
    const optOut = await mkUser(sol, 'semaviso@sol.com', 'ADMIN'); // desligou o aviso: não recebe
    await prisma.user.update({ where: { id: optOut.id }, data: { stockExpiryEmails: false } });
  });

  afterAll(async () => {
    await prisma.clinic.deleteMany({ where: { id: { in: clinicIds } } }); // cascata remove o resto (movimentos antes não existem aqui)
    await prisma.$disconnect();
  });

  it('findClinics devolve só clínicas ativas com lote com saldo na janela', async () => {
    const store = createStockExpiryStore(prisma);
    const found = (await store.findClinics(addDaysISO(today(), 31))).filter((c) => clinicIds.includes(c.id)).map((c) => c.id);
    expect(found).toEqual([sol]); // Quieta (só lote longe) e Suspensa ficam de fora
  });

  it('findClinics ignora a clínica que desligou o aviso para todos', async () => {
    const store = createStockExpiryStore(prisma);
    await prisma.clinic.update({ where: { id: sol }, data: { stockAlertsEnabled: false } });
    try {
      const found = (await store.findClinics(addDaysISO(today(), 31))).filter((c) => clinicIds.includes(c.id));
      expect(found).toEqual([]);
    } finally {
      await prisma.clinic.update({ where: { id: sol }, data: { stockAlertsEnabled: true } });
    }
    expect((await store.findClinics(addDaysISO(today(), 31))).some((c) => c.id === sol)).toBe(true);
  });

  it('findLots: vencidos primeiro, sem zerados, sem inativos, sem sem-validade e sem fora da janela', async () => {
    const store = createStockExpiryStore(prisma);
    const lots = await store.findLots(sol, addDaysISO(today(), 30));
    expect(lots.map((l) => l.lotCode)).toEqual(['VENCIDO', 'PERTO']);
    expect(lots[0]).toMatchObject({ itemName: 'Vacina', quantity: 4, unit: 'un', expiresAt: addDaysISO(today(), -3) });
  });

  it('findRecipients: só dono e gerente ativos que não desligaram o aviso (nem recepção nem inativo)', async () => {
    const store = createStockExpiryStore(prisma);
    const r = (await store.findRecipients(sol)).map((e) => e.replace(/^\d+-/, '')).sort();
    expect(r).toEqual(['dono@sol.com', 'gerente@sol.com']);
  });

  it('claim é atômico: 8 simultâneos, só um vence; no dia seguinte outro pode vencer; release devolve', async () => {
    const store = createStockExpiryStore(prisma);
    const t = today();
    const results = await Promise.all(Array.from({ length: 8 }, () => store.claim(sol, t)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await prisma.clinic.findUniqueOrThrow({ where: { id: sol } })).stockAlertSentOn?.toISOString().slice(0, 10)).toBe(t);
    expect(await store.claim(sol, t)).toBe(false);
    expect(await store.claim(sol, addDaysISO(t, 1))).toBe(true); // dia seguinte
    await store.release(sol, addDaysISO(t, 1), t); // volta ao estado anterior
    expect((await prisma.clinic.findUniqueOrThrow({ where: { id: sol } })).stockAlertSentOn?.toISOString().slice(0, 10)).toBe(t);
    await store.release(sol, t, null);
    expect((await prisma.clinic.findUniqueOrThrow({ where: { id: sol } })).stockAlertSentOn).toBeNull();
  });

  it('fluxo completo com o store real: 1 e-mail por destinatário, uma vez por dia, só para a clínica certa', async () => {
    const store = createStockExpiryStore(prisma);
    const jobs: MailJob[] = [];
    const enqueue = async (j: MailJob) => void jobs.push(j);
    // 12h local em São Paulo, para não depender da hora em que o teste roda
    const noon = new Date(`${today()}T15:00:00Z`);
    await scanStockExpiry(store, enqueue, noon);
    await scanStockExpiry(store, enqueue, noon);
    const mine = jobs.filter((j) => j.kind === 'stock-expiry' && j.clinicName === 'Estoque Sol');
    expect(mine).toHaveLength(2);
    expect(jobs.filter((j) => j.kind === 'stock-expiry' && ['Estoque Quieta', 'Estoque Suspensa'].includes(j.clinicName))).toHaveLength(0);
    const j = mine[0] as Extract<MailJob, { kind: 'stock-expiry' }>;
    expect([j.expiredTotal, j.expiringTotal]).toEqual([1, 1]);
  });
});
