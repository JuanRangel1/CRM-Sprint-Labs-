import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('LGPD: exportação e anonimização (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let patientId: string;
  let doctorToken: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'LA');
    b = await registerClinic(app, 'LB');
    doctorToken = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');

    patientId = (
      await http()
        .post('/patients')
        .set(auth(a.ownerToken))
        .send({ name: 'Maria Silva', document: '12345678900', email: 'maria@example.com', phone: '11999990000', notes: 'alergia a dipirona' })
        .expect(201)
    ).body.id;
    const pro = (await http().post('/professionals').set(auth(a.ownerToken)).send({ name: 'Dra. Ana', specialty: 'Clínica' }).expect(201)).body.id;
    await http()
      .post('/appointments')
      .set(auth(a.ownerToken))
      .send({ patientId, professionalId: pro, startsAt: '2030-03-01T10:00:00Z', endsAt: '2030-03-01T10:30:00Z', reason: 'dor de cabeça, tel 11999990000', notes: 'cliente nervosa' })
      .expect(201);
    await http().post(`/patients/${patientId}/records`).set(auth(doctorToken)).send({ title: 'Consulta', content: 'Queixa de cefaleia.' }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissões', () => {
    it('recepcionista e profissional não exportam nem anonimizam (403)', async () => {
      const rec = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().get(`/patients/${patientId}/export`).set(auth(rec)).expect(403);
      await http().get(`/patients/${patientId}/export`).set(auth(doctorToken)).expect(403);
      await http().post(`/patients/${patientId}/anonymize`).set(auth(rec)).send({ reason: 'teste de permissão', confirm: true }).expect(403);
    });

    it('outra clínica recebe 404 (sem vazar existência)', async () => {
      await http().get(`/patients/${patientId}/export`).set(auth(b.ownerToken)).expect(404);
      await http().post(`/patients/${patientId}/anonymize`).set(auth(b.ownerToken)).send({ reason: 'tentativa cruzada', confirm: true }).expect(404);
    });
  });

  describe('exportação', () => {
    it('dono exporta os dados do titular; prontuário fica de fora sem autorização', async () => {
      const res = await http().get(`/patients/${patientId}/export`).set(auth(a.ownerToken)).expect(200);
      expect(res.body.patient.name).toBe('Maria Silva');
      expect(res.body.appointments).toHaveLength(1);
      expect(res.body.recordsIncluded).toBe(false);
      expect(res.body.records).toBeNull();
    });

    it('com medical_records:read extra, o prontuário vai junto', async () => {
      await prisma.user.updateMany({ where: { email: a.ownerEmail }, data: { extraPermissions: ['medical_records:read'] } });
      const res = await http().get(`/patients/${patientId}/export`).set(auth(a.ownerToken)).expect(200);
      expect(res.body.recordsIncluded).toBe(true);
      expect(res.body.records).toHaveLength(1);
      expect(res.body.records[0].content).toBe('Queixa de cefaleia.');
      await prisma.user.updateMany({ where: { email: a.ownerEmail }, data: { extraPermissions: [] } });
    });

    it('a exportação é auditada', async () => {
      const logs = await prisma.auditLog.findMany({ where: { clinicId: a.clinicId, action: 'privacy.export' } });
      expect(logs.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('anonimização', () => {
    it('exige confirmação explícita e motivo', async () => {
      await http().post(`/patients/${patientId}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'pedido do titular' }).expect(400);
      await http().post(`/patients/${patientId}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'x', confirm: true }).expect(400);
      const still = await http().get(`/patients/${patientId}`).set(auth(a.ownerToken)).expect(200);
      expect(still.body.name).toBe('Maria Silva');
    });

    it('remove dados pessoais, mantém prontuário e histórico, e é auditada', async () => {
      await http().post(`/patients/${patientId}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'pedido do titular (art. 18 LGPD)', confirm: true }).expect(204);

      const row = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.findUniqueOrThrow({ where: { id: patientId } }));
      expect(row).toMatchObject({ name: 'Paciente anonimizado', document: null, email: null, phone: null, notes: null, active: false });
      expect(row.anonymizedAt).not.toBeNull();

      const appts = await prisma.tenantTx(a.clinicId, (tx) => tx.appointment.findMany({ where: { patientId } }));
      expect(appts).toHaveLength(1);
      expect(appts[0].reason).toBeNull();
      expect(appts[0].notes).toBeNull();

      const records = await prisma.tenantTx(a.clinicId, (tx) => tx.medicalRecordEntry.count({ where: { patientId } }));
      expect(records).toBe(1); // guarda legal do prontuário preservada

      const log = await prisma.auditLog.findFirstOrThrow({ where: { clinicId: a.clinicId, action: 'privacy.anonymize' } });
      expect(log.entityId).toBe(patientId);
      expect(JSON.stringify(log.metadata)).not.toContain('Maria');
    });

    it('anonimizar de novo devolve 409, e o paciente some da listagem', async () => {
      await http().post(`/patients/${patientId}/anonymize`).set(auth(a.ownerToken)).send({ reason: 'repetido', confirm: true }).expect(409);
      const list = await http().get('/patients?search=Maria').set(auth(a.ownerToken)).expect(200);
      expect(list.body.items).toHaveLength(0);
    });
  });
});
