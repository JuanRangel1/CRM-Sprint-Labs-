import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { StockService } from '../src/stock/stock.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Rastreabilidade de lote por paciente (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let stockOnly: string;
  let itemId: string;
  let batchId: string;
  let ana: string;
  let bia: string;
  const http = () => request(app.getHttpServer());
  const tomorrow = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'RA');
    b = await registerClinic(app, 'RB');
    stockOnly = await createStaffAndLogin(app, prisma, a.clinicId, 'FINANCE'); // lê pacientes, mas não tem estoque
    const mk = async (name: string, t = a) => (await http().post('/patients').set(auth(t.ownerToken)).send({ name }).expect(201)).body.id as string;
    ana = await mk('Ana Lote');
    bia = await mk('Bia Lote');
    itemId = (await http().post('/stock/items').set(auth(a.ownerToken)).send({ name: 'Vacina X', unit: 'dose' }).expect(201)).body.id;
    await http().post(`/stock/items/${itemId}/movements`).set(auth(a.ownerToken)).send({ type: 'IN', quantity: 20, lotCode: 'L1', expiresAt: tomorrow }).expect(201);
    batchId = (await http().get(`/stock/items/${itemId}/batches`).set(auth(a.ownerToken)).expect(200)).body[0].id;
  });
  afterAll(async () => {
    await app.close();
  });

  const out = (body: object, token = a.ownerToken) => http().post(`/stock/items/${itemId}/movements`).set(auth(token)).send({ type: 'OUT', quantity: 1, ...body });

  it('saída vinculada ao paciente grava o vínculo e baixa o lote', async () => {
    const r = (await out({ patientId: ana, quantity: 2 }).expect(201)).body;
    expect(r.patientId).toBe(ana);
    expect((await http().get(`/stock/items/${itemId}/batches`).set(auth(a.ownerToken))).body[0].quantity).toBe(18);
  });

  it('recall: o lote lista quem recebeu (com nome), e a leitura é auditada', async () => {
    await out({ patientId: bia }).expect(201);
    const r = (await http().get(`/stock/batches/${batchId}/usage`).set(auth(a.ownerToken)).expect(200)).body;
    expect(r.batch).toMatchObject({ lotCode: 'L1', itemName: 'Vacina X' });
    expect(r.items.map((i: any) => [i.patient.name, i.quantity]).sort()).toEqual([['Ana Lote', 2], ['Bia Lote', 1]]);
    expect(await prisma.auditLog.count({ where: { clinicId: a.clinicId, action: 'stock.batch_usage_read', entityId: batchId } })).toBe(1);
  });

  it('por paciente: mostra item, lote e validade', async () => {
    const r = (await http().get(`/stock/patients/${ana}/usage`).set(auth(a.ownerToken)).expect(200)).body;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ itemName: 'Vacina X', quantity: 2, lotCode: 'L1', expiresAt: tomorrow });
  });

  it('a exportação LGPD do paciente inclui o material recebido', async () => {
    const r = (await http().get(`/patients/${ana}/export`).set(auth(a.ownerToken)).expect(200)).body;
    expect(r.stockUsage).toHaveLength(1);
    expect(r.stockUsage[0]).toMatchObject({ item: 'Vacina X', quantity: 2, lotCode: 'L1' });
  });

  it('paciente de outra clínica é recusado (404) e nada é baixado', async () => {
    const outsider = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'De Outra Clínica' }).expect(201)).body.id;
    const before = (await http().get(`/stock/items/${itemId}/batches`).set(auth(a.ownerToken))).body[0].quantity;
    await out({ patientId: outsider }).expect(404);
    expect((await http().get(`/stock/items/${itemId}/batches`).set(auth(a.ownerToken))).body[0].quantity).toBe(before);
    await http().get(`/stock/patients/${outsider}/usage`).set(auth(a.ownerToken)).expect(404);
  });

  it('só em saídas: entrada ou ajuste com paciente dão 400', async () => {
    await http().post(`/stock/items/${itemId}/movements`).set(auth(a.ownerToken)).send({ type: 'IN', quantity: 1, patientId: ana }).expect(400);
    await http().post(`/stock/items/${itemId}/movements`).set(auth(a.ownerToken)).send({ type: 'ADJUST', quantity: 5, patientId: ana }).expect(400);
  });

  it('saída vinculada à consulta: a consulta define o paciente; outro paciente ou outra clínica são recusados', async () => {
    const appointment = async (t: Tenant, patientId: string, hour: number) => {
      const pro = (await http().post('/professionals').set(auth(t.ownerToken)).send({ name: `Dr. ${hour}`, specialty: 'Clínica' }).expect(201)).body.id;
      const day = new Date(Date.now() + 2 * 86_400_000);
      const startsAt = new Date(day.setUTCHours(hour, 0, 0, 0)).toISOString();
      const endsAt = new Date(day.setUTCHours(hour + 1, 0, 0, 0)).toISOString();
      return (await http().post('/appointments').set(auth(t.ownerToken)).send({ patientId, professionalId: pro, startsAt, endsAt }).expect(201)).body.id as string;
    };
    const appt = await appointment(a, ana, 12);
    const r = (await out({ appointmentId: appt }).expect(201)).body; // sem patientId: vem da consulta
    expect(r).toMatchObject({ patientId: ana, appointmentId: appt });
    await out({ appointmentId: appt, patientId: bia }).expect(400); // consulta de outro paciente
    const patB = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Pac B' }).expect(201)).body.id;
    const apptB = await appointment(b, patB, 15);
    await out({ appointmentId: apptB }).expect(404); // consulta de outra clínica
    await http().post(`/stock/items/${itemId}/movements`).set(auth(a.ownerToken)).send({ type: 'IN', quantity: 1, appointmentId: appt }).expect(400); // só em saída
    const usage = (await http().get(`/stock/patients/${ana}/usage`).set(auth(a.ownerToken)).expect(200)).body;
    expect(usage.some((u: any) => u.appointmentId === appt)).toBe(true);
  });

  it('sem permissão de estoque não consulta quem recebeu (403)', async () => {
    await http().get(`/stock/batches/${batchId}/usage`).set(auth(stockOnly)).expect(403);
    await http().get(`/stock/patients/${ana}/usage`).set(auth(stockOnly)).expect(403);
  });

  it('defesa em profundidade: o serviço recusa o vínculo a quem não tem patients:read', async () => {
    const owner = await prisma.user.findFirstOrThrow({ where: { clinicId: a.clinicId, role: 'OWNER' } });
    const user = { id: owner.id, clinicId: a.clinicId, role: owner.role, email: owner.email, name: owner.name, permissions: new Set(['stock:manage', 'stock:read']) };
    await expect(app.get(StockService).move(user, itemId, { type: 'OUT', quantity: 1, patientId: ana })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('paciente anonimizado não recebe novos vínculos, mas o histórico permanece sem identidade', async () => {
    await http().post(`/patients/${bia}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'pedido do titular', confirm: true }).expect(204);
    await out({ patientId: bia }).expect(409);
    const r = (await http().get(`/stock/batches/${batchId}/usage`).set(auth(a.ownerToken)).expect(200)).body;
    const row = r.items.find((i: any) => i.patient.id === bia);
    expect(row).toBeTruthy();
    expect(row.patient.name).not.toBe('Bia Lote');
    expect(row.patient.phone).toBeNull();
  });
});
