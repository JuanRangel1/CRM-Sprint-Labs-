import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Auditoria e relatórios (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let patientId: string;
  let doctor: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'AUA');
    b = await registerClinic(app, 'AUB');
    doctor = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');
    patientId = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Auditado' }).expect(201)).body.id;
    await http().post(`/patients/${patientId}/records`).set(auth(doctor)).send({ title: 'Consulta', content: 'Texto sigiloso do prontuário' }).expect(201);
    await http().get(`/patients/${patientId}/records`).set(auth(doctor)).expect(200);
    await http().get(`/patients/${patientId}/export`).set(auth(a.ownerToken)).expect(200);
    // clínica B também tem trilha própria
    const pb = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Paciente B' }).expect(201)).body.id;
    await http().get(`/patients/${pb}/export`).set(auth(b.ownerToken)).expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('auditoria', () => {
    it('dono vê quem leu o prontuário e quem exportou, com nomes', async () => {
      const res = await http().get('/audit').set(auth(a.ownerToken)).expect(200);
      const actions = res.body.items.map((i: { action: string }) => i.action);
      expect(actions).toEqual(expect.arrayContaining(['medical_record.read', 'medical_record.write', 'privacy.export']));
      const read = res.body.items.find((i: { action: string }) => i.action === 'medical_record.read');
      expect(read.userName).toBe('Staff PROFESSIONAL');
      expect(read.patientName).toBe('Paciente Auditado');
    });

    it('nunca vaza o conteúdo do prontuário nem eventos de outra clínica', async () => {
      const res = await http().get('/audit?pageSize=100').set(auth(a.ownerToken)).expect(200);
      expect(JSON.stringify(res.body)).not.toContain('sigiloso');
      const ownCount = await prisma.auditLog.count({ where: { clinicId: a.clinicId } });
      expect(res.body.total).toBe(ownCount); // só eventos da própria clínica
      const bLogs = await http().get('/audit').set(auth(b.ownerToken)).expect(200);
      const bNames = JSON.stringify(bLogs.body);
      expect(bNames).not.toContain('Paciente Auditado');
      expect(bNames).not.toContain('Staff PROFESSIONAL');
      const own = await prisma.auditLog.count({ where: { clinicId: b.clinicId } });
      expect(bLogs.body.total).toBe(own);
    });

    it('filtra por ação, paciente e período; rejeita filtro inválido', async () => {
      const byAction = await http().get('/audit?action=privacy.export').set(auth(a.ownerToken)).expect(200);
      expect(byAction.body.items.every((i: { action: string }) => i.action === 'privacy.export')).toBe(true);
      const byEntity = await http().get(`/audit?entityId=${patientId}`).set(auth(a.ownerToken)).expect(200);
      expect(byEntity.body.total).toBeGreaterThanOrEqual(3);
      const future = await http().get('/audit?from=2099-01-01T00:00:00Z').set(auth(a.ownerToken)).expect(200);
      expect(future.body.total).toBe(0);
      await http().get("/audit?action='; DROP TABLE users;--").set(auth(a.ownerToken)).expect(400);
      await http().get('/audit?pageSize=1000').set(auth(a.ownerToken)).expect(400);
    });

    it('lista de ações para o filtro', async () => {
      const res = await http().get('/audit/actions').set(auth(a.ownerToken)).expect(200);
      expect(res.body).toEqual(expect.arrayContaining(['privacy.export', 'medical_record.read']));
    });

    it('quem não tem audit:read recebe 403 (profissional, recepcionista, gerente)', async () => {
      await http().get('/audit').set(auth(doctor)).expect(403);
      for (const role of ['RECEPTIONIST', 'MANAGER'] as const) {
        const t = await createStaffAndLogin(app, prisma, a.clinicId, role);
        await http().get('/audit').set(auth(t)).expect(403);
      }
      await http().get('/audit').expect(401);
    });
  });

  describe('relatórios', () => {
    const range = 'from=2030-01-01T00:00:00Z&to=2030-02-01T00:00:00Z';

    it('agrega consultas do período, só da própria clínica', async () => {
      const pro = (await http().post('/professionals').set(auth(a.ownerToken)).send({ name: 'Dra. Relatório', specialty: 'Clínica' }).expect(201)).body.id;
      const mk = (start: string, end: string) =>
        http().post('/appointments').set(auth(a.ownerToken)).send({ patientId, professionalId: pro, startsAt: start, endsAt: end }).expect(201);
      const x = (await mk('2030-01-10T13:00:00Z', '2030-01-10T13:30:00Z')).body.id;
      const y = (await mk('2030-01-10T14:00:00Z', '2030-01-10T14:30:00Z')).body.id;
      await mk('2030-01-11T14:00:00Z', '2030-01-11T14:30:00Z');
      await http().patch(`/appointments/${x}`).set(auth(a.ownerToken)).send({ status: 'COMPLETED' }).expect(200);
      await http().patch(`/appointments/${y}`).set(auth(a.ownerToken)).send({ status: 'NO_SHOW' }).expect(200);

      const res = await http().get(`/reports/overview?${range}`).set(auth(a.ownerToken)).expect(200);
      expect(res.body.total).toBe(3);
      expect(res.body.byStatus).toMatchObject({ COMPLETED: 1, NO_SHOW: 1, SCHEDULED: 1 });
      expect(res.body.noShowRate).toBe(0.5);
      expect(res.body.byDay).toEqual([{ date: '2030-01-10', count: 2 }, { date: '2030-01-11', count: 1 }]);
      expect(res.body.byProfessional).toEqual([{ professionalId: pro, count: 3, name: 'Dra. Relatório' }]);
      expect(res.body.newPatients).toBe(0); // pacientes criados agora, fora de 2030

      const other = await http().get(`/reports/overview?${range}`).set(auth(b.ownerToken)).expect(200);
      expect(other.body.total).toBe(0);
    });

    it('valida o período e exige reports:read', async () => {
      await http().get('/reports/overview?from=2030-02-01T00:00:00Z&to=2030-01-01T00:00:00Z').set(auth(a.ownerToken)).expect(400);
      await http().get('/reports/overview?from=2020-01-01T00:00:00Z&to=2030-01-01T00:00:00Z').set(auth(a.ownerToken)).expect(400);
      await http().get('/reports/overview').set(auth(a.ownerToken)).expect(400);
      const rec = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().get(`/reports/overview?${range}`).set(auth(rec)).expect(403);
    });
  });
});

describe('Eventos de segurança na auditoria (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
  });
  afterAll(async () => {
    await app.close();
  });

  it('registra login, falha, bloqueio e troca de senha sem gravar senha nem e-mail digitado', async () => {
    const t = await registerClinic(app, 'SEC');
    await http().post('/auth/login').send({ email: t.ownerEmail, password: 'Senha1234' }).expect(200);
    for (let i = 0; i < 5; i++) await http().post('/auth/login').send({ email: t.ownerEmail, password: 'SenhaErrada9' }).expect(401);
    await http().post('/auth/login').send({ email: t.ownerEmail, password: 'Senha1234' }).expect(403); // bloqueada

    const res = await http().get('/audit?pageSize=100').set(auth(t.ownerToken)).expect(200);
    const count = (a: string) => res.body.items.filter((i: { action: string }) => i.action === a).length;
    expect(count('auth.login')).toBe(1);
    expect(count('auth.login_failed')).toBe(5);
    expect(count('auth.account_locked')).toBe(1);
    expect(count('auth.login_blocked')).toBe(1);
    const dump = JSON.stringify(res.body);
    expect(dump).not.toContain('SenhaErrada9');
    expect(dump).not.toContain('Senha1234');

    // troca de senha por token
    const { createHash } = await import('crypto');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: t.ownerEmail } });
    const raw = 'token-de-auditoria-com-mais-de-vinte-caracteres';
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 60_000) },
    });
    await http().post('/auth/reset-password').send({ token: raw, password: 'NovaSenha99' }).expect(204);
    // a troca de senha também zera o bloqueio
    const login = await http().post('/auth/login').send({ email: t.ownerEmail, password: 'NovaSenha99' }).expect(200);
    const after = await http().get('/audit?pageSize=100').set(auth(login.body.accessToken)).expect(200);
    expect(after.body.items.some((i: { action: string }) => i.action === 'auth.password_reset')).toBe(true);
  });

  it('e-mail inexistente não gera evento (não há clínica a quem atribuir)', async () => {
    const before = await prisma.auditLog.count();
    await http().post('/auth/login').send({ email: 'ninguem@example.com', password: 'Qualquer123' }).expect(401);
    expect(await prisma.auditLog.count()).toBe(before);
  });
});
