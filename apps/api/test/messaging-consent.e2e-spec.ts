import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Consentimento para SMS/WhatsApp (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let receptionist: string;
  const http = () => request(app.getHttpServer());
  const MOBILE = '(11) 99999-8888';

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'CA');
    b = await registerClinic(app, 'CB');
    receptionist = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
  });
  afterAll(async () => {
    await app.close();
  });

  const create = (body: object, t = a.ownerToken) => http().post('/patients').set(auth(t)).send(body);
  const get = async (id: string, t = a.ownerToken) => (await http().get(`/patients/${id}`).set(auth(t)).expect(200)).body;
  const audits = (clinicId: string, patientId: string) =>
    prisma.auditLog.findMany({ where: { clinicId, entityId: patientId, action: 'patient.messaging_consent_changed' }, orderBy: { createdAt: 'asc' } });

  it('por padrão não há consentimento', async () => {
    const p = (await create({ name: 'Sem Aceite', phone: MOBILE }).expect(201)).body;
    expect(p).toMatchObject({ messagingConsent: false, messagingConsentAt: null });
  });

  it('cadastro com consentimento e celular válido grava a data e audita', async () => {
    const p = (await create({ name: 'Com Aceite', phone: MOBILE, messagingConsent: true }).expect(201)).body;
    expect(p.messagingConsent).toBe(true);
    expect(p.messagingConsentAt).toBeTruthy();
    const log = await audits(a.clinicId, p.id);
    expect(log).toHaveLength(1);
    expect(log[0].metadata).toEqual({ granted: true });
  });

  it('consentimento exige celular válido (fixo, sem DDD ou ausente são recusados)', async () => {
    for (const phone of ['(11) 3333-4444', '99999-8888', undefined]) {
      const res = await create({ name: 'Sem Celular', ...(phone ? { phone } : {}), messagingConsent: true }).expect(400);
      expect(res.body.message).toMatch(/celular válido/);
    }
    // nada foi criado
    expect(await prisma.tenantTx(a.clinicId, (tx) => tx.patient.count({ where: { name: 'Sem Celular' } }))).toBe(0);
  });

  it('concede e revoga na edição, com auditoria e limpando a data', async () => {
    const p = (await create({ name: 'Muda de Ideia', phone: MOBILE }).expect(201)).body;
    const on = (await http().patch(`/patients/${p.id}`).set(auth(a.ownerToken)).send({ messagingConsent: true }).expect(200)).body;
    expect(on.messagingConsent).toBe(true);
    const grantedAt = on.messagingConsentAt;
    expect(grantedAt).toBeTruthy();

    // salvar de novo com o mesmo valor não reinicia a data nem gera nova auditoria
    await http().patch(`/patients/${p.id}`).set(auth(a.ownerToken)).send({ messagingConsent: true, notes: 'x' }).expect(200);
    expect((await get(p.id)).messagingConsentAt).toBe(grantedAt);

    const off = (await http().patch(`/patients/${p.id}`).set(auth(a.ownerToken)).send({ messagingConsent: false }).expect(200)).body;
    expect(off).toMatchObject({ messagingConsent: false, messagingConsentAt: null });
    expect((await audits(a.clinicId, p.id)).map((l) => (l.metadata as { granted: boolean }).granted)).toEqual([true, false]);
  });

  it('conceder usa o celular já cadastrado; se o celular for inválido a concessão é recusada e nada muda', async () => {
    const semCelular = (await create({ name: 'Sem Cel Agora' }).expect(201)).body;
    await http().patch(`/patients/${semCelular.id}`).set(auth(a.ownerToken)).send({ messagingConsent: true }).expect(400);
    expect((await get(semCelular.id)).messagingConsent).toBe(false);
    // enviando celular válido junto, concede
    await http().patch(`/patients/${semCelular.id}`).set(auth(a.ownerToken)).send({ messagingConsent: true, phone: '11 98888-7777' }).expect(200);
    expect((await get(semCelular.id)).messagingConsent).toBe(true);
  });

  it('a mudança é atômica: se a concessão falha, os outros campos do mesmo PATCH não são gravados', async () => {
    const p = (await create({ name: 'Atômico' }).expect(201)).body;
    await http().patch(`/patients/${p.id}`).set(auth(a.ownerToken)).send({ messagingConsent: true, notes: 'não pode gravar' }).expect(400);
    expect((await get(p.id)).notes).toBeNull();
  });

  it('valida o tipo e respeita permissões e isolamento entre clínicas', async () => {
    const p = (await create({ name: 'Isolado', phone: MOBILE }).expect(201)).body;
    await http().patch(`/patients/${p.id}`).set(auth(a.ownerToken)).send({ messagingConsent: 'sim' }).expect(400);
    // recepção tem patients:update; a clínica B não alcança paciente da A
    await http().patch(`/patients/${p.id}`).set(auth(receptionist)).send({ messagingConsent: true }).expect(200);
    await http().patch(`/patients/${p.id}`).set(auth(b.ownerToken)).send({ messagingConsent: false }).expect(404);
    expect((await get(p.id)).messagingConsent).toBe(true);
  });

  it('anonimizar (LGPD) revoga o consentimento e some o celular', async () => {
    const p = (await create({ name: 'Vai Anonimizar', phone: MOBILE, messagingConsent: true }).expect(201)).body;
    await http().post(`/patients/${p.id}/anonymize`).set(auth(a.ownerToken)).send({ reason: "Pedido do titular em atendimento", confirm: true }).expect(204);
    const row = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.findUniqueOrThrow({ where: { id: p.id } }));
    expect(row).toMatchObject({ messagingConsent: false, messagingConsentAt: null, phone: null });
  });

  it('a exportação de dados do titular inclui o consentimento', async () => {
    const p = (await create({ name: 'Exporta', phone: MOBILE, messagingConsent: true }).expect(201)).body;
    const res = await http().get(`/patients/${p.id}/export`).set(auth(a.ownerToken)).expect(200);
    expect(JSON.stringify(res.body)).toContain('messagingConsent');
  });
});
