import { INestApplication } from '@nestjs/common';
import { createHash } from 'crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Gestão de equipe (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'TA');
    b = await registerClinic(app, 'TB');
    // Este arquivo testa regras de equipe, não limites de plano (ver plans.e2e-spec.ts).
    await prisma.clinic.updateMany({ where: { id: { in: [a.clinicId, b.clinicId] } }, data: { plan: 'ENTERPRISE' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('proprietário convida recepcionista; convidado define senha pelo token e entra', async () => {
    const res = await http()
      .post('/users/invite')
      .set(auth(a.ownerToken))
      .send({ name: 'Rita Recepção', email: 'rita@example.com', role: 'RECEPTIONIST' })
      .expect(201);
    expect(res.body.passwordHash).toBeUndefined();

    // em teste não há envio real: troca o token por um conhecido
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'rita@example.com' } });
    const raw = 'convite-de-teste-com-mais-de-vinte-caracteres';
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 60_000) },
    });
    await http().post('/auth/reset-password').send({ token: raw, password: 'SenhaNova123' }).expect(204);
    await http().post('/auth/login').send({ email: 'rita@example.com', password: 'SenhaNova123' }).expect(200);
  });

  it('convidar profissional com especialidade cria o cadastro na agenda', async () => {
    await http()
      .post('/users/invite')
      .set(auth(a.ownerToken))
      .send({ name: 'Dr. Paulo', email: 'paulo@example.com', role: 'PROFESSIONAL', specialty: 'Ortopedia' })
      .expect(201);
    const pros = await http().get('/professionals').set(auth(a.ownerToken)).expect(200);
    expect(pros.body.map((p: { name: string }) => p.name)).toContain('Dr. Paulo');
  });

  it('listagem de equipe é isolada por clínica', async () => {
    const mine = await http().get('/users').set(auth(a.ownerToken)).expect(200);
    const theirs = await http().get('/users').set(auth(b.ownerToken)).expect(200);
    expect(mine.body.map((u: { email: string }) => u.email)).toContain('rita@example.com');
    expect(theirs.body.map((u: { email: string }) => u.email)).not.toContain('rita@example.com');
    expect(mine.body.every((u: { passwordHash?: string }) => u.passwordHash === undefined)).toBe(true);
  });

  it('B não edita nem desativa usuário de A (404)', async () => {
    const rita = await prisma.user.findUniqueOrThrow({ where: { email: 'rita@example.com' } });
    await http().patch(`/users/${rita.id}`).set(auth(b.ownerToken)).send({ status: 'INACTIVE' }).expect(404);
    const still = await prisma.user.findUniqueOrThrow({ where: { id: rita.id } });
    expect(still.status).toBe('ACTIVE');
  });

  it('e-mail duplicado (mesmo em outra clínica) é rejeitado', async () => {
    await http()
      .post('/users/invite')
      .set(auth(b.ownerToken))
      .send({ name: 'Rita Clone', email: 'rita@example.com', role: 'RECEPTIONIST' })
      .expect(409);
  });

  describe('escalonamento de privilégio', () => {
    it('ninguém convida outro proprietário nem superadmin', async () => {
      await http().post('/users/invite').set(auth(a.ownerToken)).send({ name: 'Xavier', email: 'x1@example.com', role: 'OWNER' }).expect(403);
      await http().post('/users/invite').set(auth(a.ownerToken)).send({ name: 'Xavier', email: 'x2@example.com', role: 'SUPER_ADMIN' }).expect(403);
    });

    it('admin não cria admin, mas cria gerente', async () => {
      const adminToken = await createStaffAndLogin(app, prisma, a.clinicId, 'ADMIN');
      await http().post('/users/invite').set(auth(adminToken)).send({ name: 'Yara', email: 'y1@example.com', role: 'ADMIN' }).expect(403);
      await http().post('/users/invite').set(auth(adminToken)).send({ name: 'Yara', email: 'y2@example.com', role: 'MANAGER' }).expect(201);
    });

    it('admin não concede prontuário (não o possui), mas o proprietário concede', async () => {
      const adminToken = await createStaffAndLogin(app, prisma, a.clinicId, 'ADMIN');
      await http()
        .post('/users/invite')
        .set(auth(adminToken))
        .send({ name: 'Zeca', email: 'z1@example.com', role: 'RECEPTIONIST', extraPermissions: ['medical_records:read'] })
        .expect(403);
      await http()
        .post('/users/invite')
        .set(auth(a.ownerToken))
        .send({ name: 'Zeca', email: 'z2@example.com', role: 'RECEPTIONIST', extraPermissions: ['medical_records:read'] })
        .expect(201);
    });

    it('permissão inexistente é rejeitada', async () => {
      await http()
        .post('/users/invite')
        .set(auth(a.ownerToken))
        .send({ name: 'Wanda', email: 'w1@example.com', role: 'RECEPTIONIST', extraPermissions: ['tudo:tudo'] })
        .expect(400);
    });

    it('admin não altera o proprietário; ninguém altera o próprio papel', async () => {
      const adminToken = await createStaffAndLogin(app, prisma, a.clinicId, 'ADMIN');
      const owner = await prisma.user.findUniqueOrThrow({ where: { email: a.ownerEmail } });
      await http().patch(`/users/${owner.id}`).set(auth(adminToken)).send({ status: 'INACTIVE' }).expect(403);
      await http().patch(`/users/${owner.id}`).set(auth(a.ownerToken)).send({ role: 'FINANCE' }).expect(400);
      await http().patch(`/users/${owner.id}`).set(auth(a.ownerToken)).send({ status: 'INACTIVE' }).expect(400);
    });

    it('recepcionista não acessa a gestão de equipe', async () => {
      const token = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().get('/users').set(auth(token)).expect(403);
      await http().post('/users/invite').set(auth(token)).send({ name: 'Quiteria', email: 'q@example.com', role: 'FINANCE' }).expect(403);
    });
  });

  describe('reenvio de convite', () => {
    it('reenvia para quem nunca entrou; recusa quem já entrou, o próprio usuário e outra clínica', async () => {
      await http().post('/users/invite').set(auth(a.ownerToken)).send({ name: 'Nova', email: 'nova@example.com', role: 'FINANCE' }).expect(201);
      const nova = await prisma.user.findUniqueOrThrow({ where: { email: 'nova@example.com' } });
      await http().post(`/users/${nova.id}/resend-invite`).set(auth(a.ownerToken)).expect(202);
      const tokens = await prisma.passwordResetToken.count({ where: { userId: nova.id } });
      expect(tokens).toBe(2); // convite original + reenvio

      // já entrou (Rita fez login nos testes acima)
      const rita = await prisma.user.findUniqueOrThrow({ where: { email: 'rita@example.com' } });
      await http().post(`/users/${rita.id}/resend-invite`).set(auth(a.ownerToken)).expect(400);

      // o próprio proprietário e usuários de outra clínica
      const owner = await prisma.user.findUniqueOrThrow({ where: { email: a.ownerEmail } });
      await http().post(`/users/${owner.id}/resend-invite`).set(auth(a.ownerToken)).expect(403);
      await http().post(`/users/${nova.id}/resend-invite`).set(auth(b.ownerToken)).expect(404);
    });

    it('recepcionista não reenvia convites', async () => {
      const nova = await prisma.user.findUniqueOrThrow({ where: { email: 'nova@example.com' } });
      const token = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().post(`/users/${nova.id}/resend-invite`).set(auth(token)).expect(403);
    });
  });

  it('desativar usuário derruba o acesso imediatamente e encerra sessões', async () => {
    const login = await http().post('/auth/login').send({ email: 'rita@example.com', password: 'SenhaNova123' }).expect(200);
    await http().get('/patients').set(auth(login.body.accessToken)).expect(200);

    const rita = await prisma.user.findUniqueOrThrow({ where: { email: 'rita@example.com' } });
    await http().patch(`/users/${rita.id}`).set(auth(a.ownerToken)).send({ status: 'INACTIVE' }).expect(200);

    await http().get('/patients').set(auth(login.body.accessToken)).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(401);
    await http().post('/auth/login').send({ email: 'rita@example.com', password: 'SenhaNova123' }).expect(403);
  });

  it('as alterações ficam registradas na auditoria da clínica', async () => {
    const logs = await prisma.auditLog.findMany({ where: { clinicId: a.clinicId, action: { in: ['user.invited', 'user.updated'] } } });
    expect(logs.length).toBeGreaterThanOrEqual(3);
  });
});
