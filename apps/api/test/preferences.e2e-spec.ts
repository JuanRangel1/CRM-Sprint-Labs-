import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Preferências da conta (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let manager: string;
  const http = () => request(app.getHttpServer());
  const me = async (t: string) => (await http().get('/auth/me').set(auth(t)).expect(200)).body;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'PR');
    manager = await createStaffAndLogin(app, prisma, a.clinicId, 'MANAGER');
  });
  afterAll(async () => {
    await app.close();
  });

  it('por padrão recebe o aviso de validade', async () => {
    expect((await me(a.ownerToken)).preferences).toEqual({ stockExpiryEmails: true });
  });

  it('desliga e religa; o /me reflete e o banco guarda', async () => {
    const off = await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: false }).expect(200);
    expect(off.body).toEqual({ stockExpiryEmails: false });
    expect((await me(manager)).preferences.stockExpiryEmails).toBe(false);
    const id = (await me(manager)).id;
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).stockExpiryEmails).toBe(false);
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: true }).expect(200);
    expect((await me(manager)).preferences.stockExpiryEmails).toBe(true);
  });

  it('só mexe na própria conta: a preferência de outro usuário não muda', async () => {
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: false }).expect(200);
    expect((await me(a.ownerToken)).preferences.stockExpiryEmails).toBe(true);
    // não há como apontar para outro usuário
    const ownerId = (await me(a.ownerToken)).id;
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: false, userId: ownerId }).expect(400);
    await http().patch(`/auth/me/preferences/${ownerId}`).set(auth(manager)).send({ stockExpiryEmails: false }).expect(404);
  });

  it('valida entrada e exige login', async () => {
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: 'não' }).expect(400);
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ stockExpiryEmails: 0 }).expect(400);
    await http().patch('/auth/me/preferences').set(auth(manager)).send({ role: 'OWNER' }).expect(400); // campo estranho
    await http().patch('/auth/me/preferences').send({ stockExpiryEmails: true }).expect(401);
    expect((await me(manager)).role).toBe('MANAGER');
  });

  it('corpo vazio não altera nada', async () => {
    const before = (await me(manager)).preferences;
    const res = await http().patch('/auth/me/preferences').set(auth(manager)).send({}).expect(200);
    expect(res.body).toEqual(before);
  });
});
