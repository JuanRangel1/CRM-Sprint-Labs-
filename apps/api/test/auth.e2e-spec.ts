import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, registerClinic, resetDb } from './helpers';

describe('Autenticação (e2e)', () => {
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

  it('cadastra clínica e proprietário, e o token funciona', async () => {
    const t = await registerClinic(app, 'auth');
    const me = await http().get('/auth/me').set(auth(t.ownerToken)).expect(200);
    expect(me.body.role).toBe('OWNER');
    expect(me.body.clinic.id).toBe(t.clinicId);
  });

  it('rejeita e-mail duplicado e senha fraca', async () => {
    const t = await registerClinic(app, 'dup');
    await http()
      .post('/auth/register')
      .send({ clinicName: 'Clínica X', clinicEmail: 'x@x.com', ownerName: 'Dono', ownerEmail: t.ownerEmail, password: 'Senha1234' })
      .expect(409);
    await http()
      .post('/auth/register')
      .send({ clinicName: 'Clínica X', clinicEmail: 'x@x.com', ownerName: 'Dono', ownerEmail: 'novo@x.com', password: 'somenteletras' })
      .expect(400);
  });

  it('refresh rotaciona o token e a reutilização do antigo revoga a família', async () => {
    const t = await registerClinic(app, 'refresh');
    const first = await http().post('/auth/refresh').send({ refreshToken: t.ownerRefresh }).expect(200);
    expect(first.body.refreshToken).not.toBe(t.ownerRefresh);

    // reutiliza o token antigo: detectado como roubo
    await http().post('/auth/refresh').send({ refreshToken: t.ownerRefresh }).expect(401);
    // o token novo (mesma família) também foi revogado
    await http().post('/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
  });

  it('logout revoga a sessão', async () => {
    const t = await registerClinic(app, 'logout');
    await http().post('/auth/logout').send({ refreshToken: t.ownerRefresh }).expect(204);
    await http().post('/auth/refresh').send({ refreshToken: t.ownerRefresh }).expect(401);
  });

  it('bloqueia a conta após tentativas excessivas', async () => {
    const t = await registerClinic(app, 'lock');
    for (let i = 0; i < 5; i++) {
      await http().post('/auth/login').send({ email: t.ownerEmail, password: 'errada123' }).expect(401);
    }
    // mesmo com a senha certa, fica bloqueada
    await http().post('/auth/login').send({ email: t.ownerEmail, password: 'Senha1234' }).expect(403);
  });

  it('recuperação de senha: token de uso único, troca a senha e encerra sessões', async () => {
    const t = await registerClinic(app, 'reset');
    await http().post('/auth/forgot-password').send({ email: t.ownerEmail }).expect(202);
    // e-mail inexistente recebe a mesma resposta
    await http().post('/auth/forgot-password').send({ email: 'ninguem@example.com' }).expect(202);

    // em teste não há envio real; gera um token conhecido direto no banco
    const { createHash } = await import('crypto');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: t.ownerEmail } });
    const raw = 'token-de-teste-com-mais-de-vinte-caracteres';
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 60_000) },
    });

    await http().post('/auth/reset-password').send({ token: raw, password: 'NovaSenha99' }).expect(204);
    await http().post('/auth/reset-password').send({ token: raw, password: 'OutraSenha99' }).expect(400);
    await http().post('/auth/refresh').send({ refreshToken: t.ownerRefresh }).expect(401);
    await http().post('/auth/login').send({ email: t.ownerEmail, password: 'NovaSenha99' }).expect(200);
  });
});
