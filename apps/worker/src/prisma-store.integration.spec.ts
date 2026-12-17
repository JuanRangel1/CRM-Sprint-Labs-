/**
 * Integração com Postgres REAL. Só roda com DATABASE_URL definida e o schema aplicado.
 * Cria e remove os próprios dados (clínicas isoladas); não trunca nada.
 */
import { parseDatabaseUrl } from '@crmclinicas/types';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { createPrismaStore } from './prisma-store';
import { scanReminders } from './reminders';

const URL = process.env.DATABASE_URL;
const d = URL ? describe : describe.skip;

const H = 3_600_000;

d('createPrismaStore (Postgres real)', () => {
  jest.setTimeout(30_000);
  let prisma: PrismaClient;
  const clinicIds: string[] = [];
  let target: string; // id da consulta elegível
  let phoneOnlyId: string;

  beforeAll(async () => {
    const { connectionString, schema } = parseDatabaseUrl(URL);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
    const now = Date.now();

    const clinic = await prisma.clinic.create({ data: { name: 'Clínica Sol', email: 'sol@example.com' } });
    const suspended = await prisma.clinic.create({ data: { name: 'Clínica Suspensa', email: 's@example.com', status: 'SUSPENDED' } });
    clinicIds.push(clinic.id, suspended.id);

    const pro = await prisma.professional.create({ data: { clinicId: clinic.id, name: 'Dr. João', specialty: 'Clínica geral' } });
    const proS = await prisma.professional.create({ data: { clinicId: suspended.id, name: 'Dra. S', specialty: 'x' } });
    const withEmail = await prisma.patient.create({ data: { clinicId: clinic.id, name: 'Maria', email: 'maria@example.com' } });
    const noEmail = await prisma.patient.create({ data: { clinicId: clinic.id, name: 'Sem Email' } });
    const inactive = await prisma.patient.create({ data: { clinicId: clinic.id, name: 'Inativa', email: 'i@example.com', active: false } });
    const onlyPhone = await prisma.patient.create({ data: { clinicId: clinic.id, name: 'Só Celular', phone: '(11) 99999-8888', messagingConsent: true, messagingConsentAt: new Date() } });
    const phoneNoConsent = await prisma.patient.create({ data: { clinicId: clinic.id, name: 'Celular Sem Aceite', phone: '(11) 98888-7777' } });
    const patientS = await prisma.patient.create({ data: { clinicId: suspended.id, name: 'Paciente S', email: 'ps@example.com' } });

    const mk = (clinicId: string, patientId: string, professionalId: string, hours: number, status: 'SCHEDULED' | 'CONFIRMED' | 'CANCELED' = 'SCHEDULED') =>
      prisma.appointment.create({ data: { clinicId, patientId, professionalId, startsAt: new Date(now + hours * H), endsAt: new Date(now + hours * H + 1_800_000), status } });

    target = (await mk(clinic.id, withEmail.id, pro.id, 10, 'CONFIRMED')).id; // elegível
    await mk(clinic.id, withEmail.id, pro.id, 11, 'CANCELED'); // cancelada
    await mk(clinic.id, withEmail.id, pro.id, 30); // fora da janela
    await mk(clinic.id, noEmail.id, pro.id, 12); // paciente sem e-mail
    await mk(clinic.id, inactive.id, pro.id, 13); // paciente inativo
    await mk(suspended.id, patientS.id, proS.id, 14); // clínica suspensa
    phoneOnlyId = (await mk(clinic.id, onlyPhone.id, pro.id, 15)).id; // sem e-mail, mas com celular autorizado: elegível
    await mk(clinic.id, phoneNoConsent.id, pro.id, 16); // celular sem consentimento e sem e-mail: não
  });

  afterAll(async () => {
    await prisma.clinic.deleteMany({ where: { id: { in: clinicIds } } }); // cascata remove o resto
    await prisma.$disconnect();
  });

  const window = () => [new Date(Date.now() + 2 * H), new Date(Date.now() + 24 * H)] as const;

  it('findCandidates devolve só a consulta elegível, com os dados mapeados', async () => {
    const store = createPrismaStore(prisma);
    const rows = (await store.findCandidates(...window())).filter((r) => r.id === target || clinicIds.length);
    const all = rows.filter((r) => ['Clínica Sol', 'Clínica Suspensa'].includes(r.clinicName));
    // elegíveis: a consulta com e-mail e a do paciente só com celular autorizado
    expect(all.map((r) => r.id).sort()).toEqual([target, phoneOnlyId].sort());
    const phoneOnly = all.find((r) => r.id === phoneOnlyId);
    expect(phoneOnly).toMatchObject({ patientEmail: null, patientPhone: '(11) 99999-8888', messagingConsent: true });
    const mine = all.filter((r) => r.id === target);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      id: target,
      clinicId: expect.any(String),
      status: 'CONFIRMED',
      patientName: 'Maria',
      patientEmail: 'maria@example.com',
      professionalName: 'Dr. João',
      clinicName: 'Clínica Sol',
      timeZone: 'America/Sao_Paulo',
      reminderSentAt: null,
    });
  });

  it('claim é atômico: duas reivindicações simultâneas, só uma vence', async () => {
    const store = createPrismaStore(prisma);
    const results = await Promise.all(Array.from({ length: 8 }, () => store.claim(target, new Date())));
    expect(results.filter(Boolean)).toHaveLength(1);
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: target } });
    expect(row.reminderSentAt).not.toBeNull();
    // depois de reivindicada, some da lista de candidatas
    const again = await store.findCandidates(...window());
    expect(again.find((r) => r.id === target)).toBeUndefined();
  });

  it('claim com hash grava só o hash; release apaga o hash junto com a marca', async () => {
    const store = createPrismaStore(prisma);
    await prisma.appointment.updateMany({ where: { id: target }, data: { reminderSentAt: null, confirmationTokenHash: null } });
    expect(await store.claim(target, new Date(), 'hash-de-teste')).toBe(true);
    expect((await prisma.appointment.findUniqueOrThrow({ where: { id: target } })).confirmationTokenHash).toBe('hash-de-teste');
    await store.release(target);
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: target } });
    expect(row.reminderSentAt).toBeNull();
    expect(row.confirmationTokenHash).toBeNull();
    await store.claim(target, new Date()); // volta ao estado do teste seguinte
  });

  it('release devolve a consulta à fila de lembretes', async () => {
    const store = createPrismaStore(prisma);
    await store.release(target);
    const again = await store.findCandidates(...window());
    expect(again.find((r) => r.id === target)).toBeDefined();
  });

  it('fluxo completo: scanReminders com o store real enfileira 1 vez e não repete', async () => {
    const store = createPrismaStore(prisma);
    const jobs: { to: string; clinicName: string }[] = [];
    const enqueue = async (j: { to: string; clinicName: string }) => void jobs.push(j);
    const first = await scanReminders(store, enqueue as never);
    const second = await scanReminders(store, enqueue as never);
    const mine = jobs.filter((j) => j.clinicName === 'Clínica Sol');
    expect(mine).toHaveLength(1);
    expect(mine[0].to).toBe('maria@example.com');
    // (a consulta só com celular não gera e-mail: sem canal de mensagem ligado, é pulada)
    expect(first.queued).toBeGreaterThanOrEqual(1);
    expect(second.queued).toBe(0);
  });

  it('se o enqueue falha, a marca é desfeita e a próxima varredura tenta de novo', async () => {
    const store = createPrismaStore(prisma);
    // volta ao estado inicial
    await prisma.appointment.updateMany({ where: { id: target }, data: { reminderSentAt: null } });
    const failed = await scanReminders(store, async () => {
      throw new Error('fila fora do ar');
    });
    expect(failed.failed).toBeGreaterThanOrEqual(1);
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: target } });
    expect(row.reminderSentAt).toBeNull();
  });
});
