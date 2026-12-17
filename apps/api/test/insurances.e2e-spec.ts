import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Convênios (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'IA');
    b = await registerClinic(app, 'IB');
  });
  afterAll(async () => {
    await app.close();
  });

  const create = (t: Tenant, name: string, extra: object = {}) => http().post('/insurances').set(auth(t.ownerToken)).send({ name, ...extra });

  it('cria, lista, não duplica nome na clínica e permite o mesmo nome em outra', async () => {
    const created = await create(a, 'Unimed', { code: '123456' }).expect(201);
    expect(created.body).toMatchObject({ name: 'Unimed', code: '123456', active: true, clinicId: a.clinicId });
    await create(a, 'Unimed').expect(409);
    await create(b, 'Unimed').expect(201);
    const list = await http().get('/insurances').set(auth(a.ownerToken)).expect(200);
    expect(list.body.map((i: { name: string }) => i.name)).toEqual(['Unimed']);
  });

  it('clinicId no corpo é rejeitado; nome curto também', async () => {
    await create(a, 'Bradesco', { clinicId: b.clinicId }).expect(400);
    await create(a, 'X').expect(400);
  });

  it('desativa (não apaga) e some da lista padrão, mas aparece com includeInactive', async () => {
    const id = (await create(a, 'Amil').expect(201)).body.id;
    await http().patch(`/insurances/${id}`).set(auth(a.ownerToken)).send({ active: false }).expect(200);
    const def = await http().get('/insurances').set(auth(a.ownerToken)).expect(200);
    expect(def.body.map((i: { name: string }) => i.name)).not.toContain('Amil');
    const all = await http().get('/insurances?includeInactive=true').set(auth(a.ownerToken)).expect(200);
    expect(all.body.map((i: { name: string }) => i.name)).toContain('Amil');
    await http().delete(`/insurances/${id}`).set(auth(a.ownerToken)).expect(404); // não existe DELETE
  });

  it('outra clínica não vê nem altera convênio alheio (404)', async () => {
    const id = (await create(a, 'SulAmérica').expect(201)).body.id;
    await http().patch(`/insurances/${id}`).set(auth(b.ownerToken)).send({ name: 'Invadido' }).expect(404);
    const bList = await http().get('/insurances?includeInactive=true').set(auth(b.ownerToken)).expect(200);
    expect(bList.body.map((i: { id: string }) => i.id)).not.toContain(id);
    const still = await prisma.tenantTx(a.clinicId, (tx) => tx.insurance.findUniqueOrThrow({ where: { id } }));
    expect(still.name).toBe('SulAmérica');
  });

  it('permissões: recepção lê mas não cria; gerente cria; sem token 401', async () => {
    const rec = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
    await http().get('/insurances').set(auth(rec)).expect(200);
    await http().post('/insurances').set(auth(rec)).send({ name: 'Porto Seguro' }).expect(403);
    const mgr = await createStaffAndLogin(app, prisma, a.clinicId, 'MANAGER');
    await http().post('/insurances').set(auth(mgr)).send({ name: 'Porto Seguro' }).expect(201);
    await http().get('/insurances').expect(401);
  });

  describe('vínculo com o paciente', () => {
    let insA: string;
    let insB: string;
    beforeAll(async () => {
      insA = (await create(a, 'Hapvida').expect(201)).body.id;
      insB = (await create(b, 'Hapvida B').expect(201)).body.id;
    });

    it('paciente com convênio da própria clínica; a ficha mostra o nome', async () => {
      const p = await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Conv', insuranceId: insA, insuranceCardNumber: '0001-2222' }).expect(201);
      expect(p.body.insurance).toEqual({ id: insA, name: 'Hapvida' });
      const got = await http().get(`/patients/${p.body.id}`).set(auth(a.ownerToken)).expect(200);
      expect(got.body).toMatchObject({ insuranceCardNumber: '0001-2222', insurance: { name: 'Hapvida' } });
      const list = await http().get('/patients?search=Conv').set(auth(a.ownerToken)).expect(200);
      expect(list.body.items[0].insurance.name).toBe('Hapvida');
    });

    it('convênio de OUTRA clínica é recusado na criação e na edição (404)', async () => {
      await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Cruz', insuranceId: insB }).expect(404);
      const p = await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Edit' }).expect(201);
      await http().patch(`/patients/${p.body.id}`).set(auth(a.ownerToken)).send({ insuranceId: insB }).expect(404);
      await http().patch(`/patients/${p.body.id}`).set(auth(a.ownerToken)).send({ insuranceId: 'nao-e-uuid' }).expect(400);
    });

    it('null remove o vínculo; convênio desativado continua na ficha', async () => {
      const p = await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Troca', insuranceId: insA }).expect(201);
      await http().patch(`/insurances/${insA}`).set(auth(a.ownerToken)).send({ active: false }).expect(200);
      const kept = await http().get(`/patients/${p.body.id}`).set(auth(a.ownerToken)).expect(200);
      expect(kept.body.insurance.name).toBe('Hapvida'); // histórico preservado
      await http().patch(`/insurances/${insA}`).set(auth(a.ownerToken)).send({ active: true }).expect(200);
      await http().patch(`/patients/${p.body.id}`).set(auth(a.ownerToken)).send({ insuranceId: null, insuranceCardNumber: null }).expect(200);
      const cleared = await http().get(`/patients/${p.body.id}`).set(auth(a.ownerToken)).expect(200);
      expect(cleared.body.insurance).toBeNull();
      expect(cleared.body.insuranceCardNumber).toBeNull();
    });

    it('anonimizar apaga a carteirinha e o vínculo (dado pessoal)', async () => {
      const p = await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Anon', insuranceId: insA, insuranceCardNumber: '9999-0000' }).expect(201);
      await http().post(`/patients/${p.body.id}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'pedido do titular', confirm: true }).expect(204);
      const row = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.findUniqueOrThrow({ where: { id: p.body.id } }));
      expect(row.insuranceCardNumber).toBeNull();
      expect(row.insuranceId).toBeNull();
    });
  });
});
