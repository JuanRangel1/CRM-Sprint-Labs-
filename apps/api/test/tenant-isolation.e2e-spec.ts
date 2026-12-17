import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Isolamento multi-tenant (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let patientA: string;
  let professionalA: string;
  let appointmentA: string;
  let patientB: string;
  let professionalB: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'A');
    b = await registerClinic(app, 'B');

    patientA = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente da A', document: '111' }).expect(201)).body.id;
    patientB = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Paciente da B', document: '111' }).expect(201)).body.id;
    professionalA = (await http().post('/professionals').set(auth(a.ownerToken)).send({ name: 'Dra. A', specialty: 'Dermatologia' }).expect(201)).body.id;
    professionalB = (await http().post('/professionals').set(auth(b.ownerToken)).send({ name: 'Dr. B', specialty: 'Cardiologia' }).expect(201)).body.id;
    appointmentA = (
      await http()
        .post('/appointments')
        .set(auth(a.ownerToken))
        .send({ patientId: patientA, professionalId: professionalA, startsAt: '2030-01-10T10:00:00Z', endsAt: '2030-01-10T10:30:00Z' })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('pacientes', () => {
    it('listagem de B não contém pacientes de A (mesmo CPF pode existir em clínicas diferentes)', async () => {
      const res = await http().get('/patients').set(auth(b.ownerToken)).expect(200);
      const ids = res.body.items.map((p: { id: string }) => p.id);
      expect(ids).toEqual([patientB]);
    });

    it('B não lê paciente de A por id (404, sem vazar existência)', async () => {
      await http().get(`/patients/${patientA}`).set(auth(b.ownerToken)).expect(404);
    });

    it('B não atualiza paciente de A', async () => {
      await http().patch(`/patients/${patientA}`).set(auth(b.ownerToken)).send({ name: 'Invadido' }).expect(404);
      const still = await http().get(`/patients/${patientA}`).set(auth(a.ownerToken)).expect(200);
      expect(still.body.name).toBe('Paciente da A');
    });

    it('B não exclui paciente de A', async () => {
      await http().delete(`/patients/${patientA}`).set(auth(b.ownerToken)).expect(404);
      const still = await http().get(`/patients/${patientA}`).set(auth(a.ownerToken)).expect(200);
      expect(still.body.active).toBe(true);
    });

    it('clinicId enviado pelo cliente é rejeitado; nunca é usado', async () => {
      const res = await http()
        .post('/patients')
        .set(auth(b.ownerToken))
        .send({ name: 'Tentativa', clinicId: a.clinicId })
        .expect(400);
      expect(JSON.stringify(res.body)).toContain('clinicId');
    });

    it('clinicId na query string também não muda o escopo', async () => {
      const res = await http().get(`/patients?clinicId=${a.clinicId}`).set(auth(b.ownerToken));
      // a query com campo desconhecido é rejeitada; em nenhum caso retorna dados de A
      expect([200, 400]).toContain(res.status);
      if (res.status === 200) {
        expect(res.body.items.map((p: { id: string }) => p.id)).not.toContain(patientA);
      }
    });
  });

  describe('profissionais e agendamentos', () => {
    it('B não vê profissionais de A', async () => {
      const res = await http().get('/professionals').set(auth(b.ownerToken)).expect(200);
      expect(res.body.map((p: { id: string }) => p.id)).toEqual([professionalB]);
    });

    it('B não edita profissional de A', async () => {
      await http().patch(`/professionals/${professionalA}`).set(auth(b.ownerToken)).send({ name: 'Xavier' }).expect(404);
    });

    it('B não vê agendamentos de A', async () => {
      const res = await http()
        .get('/appointments?from=2029-01-01T00:00:00Z&to=2031-01-01T00:00:00Z')
        .set(auth(b.ownerToken))
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it('B não altera nem cancela agendamento de A', async () => {
      await http().patch(`/appointments/${appointmentA}`).set(auth(b.ownerToken)).send({ status: 'CONFIRMED' }).expect(404);
      await http().delete(`/appointments/${appointmentA}`).set(auth(b.ownerToken)).expect(404);
      const rows = await http()
        .get('/appointments?from=2029-01-01T00:00:00Z&to=2031-01-01T00:00:00Z')
        .set(auth(a.ownerToken))
        .expect(200);
      expect(rows.body[0].status).toBe('SCHEDULED');
    });

    it('B não cria agendamento usando paciente ou profissional de A (referência cruzada)', async () => {
      const base = { startsAt: '2030-02-01T10:00:00Z', endsAt: '2030-02-01T10:30:00Z' };
      await http().post('/appointments').set(auth(b.ownerToken)).send({ ...base, patientId: patientA, professionalId: professionalB }).expect(404);
      await http().post('/appointments').set(auth(b.ownerToken)).send({ ...base, patientId: patientB, professionalId: professionalA }).expect(404);
    });
  });

  describe('sessões', () => {
    it('usuário não revoga sessão de outro usuário', async () => {
      const sessionsA = await http().get('/auth/sessions').set(auth(a.ownerToken)).expect(200);
      const sessionId = sessionsA.body[0].id;
      await http().delete(`/auth/sessions/${sessionId}`).set(auth(b.ownerToken)).expect(404);
      await http().get('/auth/sessions').set(auth(a.ownerToken)).expect(200);
    });
  });

  describe('RBAC', () => {
    it('recepcionista cadastra paciente, mas não acessa financeiro/relatórios nem prontuário', async () => {
      const token = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().post('/patients').set(auth(token)).send({ name: 'Novo' }).expect(201);
      await http().delete(`/patients/${patientA}`).set(auth(token)).expect(403);
      const me = await http().get('/auth/me').set(auth(token)).expect(200);
      expect(me.body.permissions).not.toContain('finance:read');
      expect(me.body.permissions).not.toContain('medical_records:read');
    });

    it('permissão extra concedida ao usuário aparece em /auth/me', async () => {
      const token = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST', ['medical_records:read']);
      const me = await http().get('/auth/me').set(auth(token)).expect(200);
      expect(me.body.permissions).toContain('medical_records:read');
    });

    it('requisições sem token são rejeitadas', async () => {
      await http().get('/patients').expect(401);
    });

    it('superadmin (sem clínica) não acessa rotas de dados de clínica', async () => {
      await prisma.user.create({
        data: {
          email: 'root@plataforma.com',
          name: 'Root',
          role: 'SUPER_ADMIN',
          passwordHash: await (await import('bcryptjs')).hash('Senha1234', 4),
        },
      });
      const login = await http().post('/auth/login').send({ email: 'root@plataforma.com', password: 'Senha1234' }).expect(200);
      await http().get('/patients').set(auth(login.body.accessToken)).expect(403);
    });
  });

  describe('clínica suspensa', () => {
    it('token de clínica suspensa deixa de funcionar imediatamente', async () => {
      const c = await registerClinic(app, 'C');
      await http().get('/patients').set(auth(c.ownerToken)).expect(200);
      await prisma.clinic.update({ where: { id: c.clinicId }, data: { status: 'SUSPENDED' } });
      await http().get('/patients').set(auth(c.ownerToken)).expect(403);
    });
  });
});
