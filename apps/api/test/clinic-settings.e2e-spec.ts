import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Configurações da clínica (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let receptionist: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'SA');
    b = await registerClinic(app, 'SB');
    receptionist = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
  });
  afterAll(async () => {
    await app.close();
  });

  it('o aviso de validade vem ligado por padrão e aparece em /auth/me', async () => {
    expect((await http().get('/clinic/settings').set(auth(a.ownerToken)).expect(200)).body).toEqual({ stockAlertsEnabled: true });
    expect((await http().get('/auth/me').set(auth(a.ownerToken)).expect(200)).body.clinic.stockAlertsEnabled).toBe(true);
  });

  it('proprietário desliga só a própria clínica e a mudança é auditada uma vez', async () => {
    await http().patch('/clinic/settings').set(auth(a.ownerToken)).send({ stockAlertsEnabled: false }).expect(200);
    await http().patch('/clinic/settings').set(auth(a.ownerToken)).send({ stockAlertsEnabled: false }).expect(200); // repetir não duplica
    expect((await http().get('/clinic/settings').set(auth(a.ownerToken)).expect(200)).body.stockAlertsEnabled).toBe(false);
    expect((await http().get('/clinic/settings').set(auth(b.ownerToken)).expect(200)).body.stockAlertsEnabled).toBe(true);
    const log = await prisma.auditLog.findMany({ where: { clinicId: a.clinicId, action: 'clinic.settings_changed' } });
    expect(log).toHaveLength(1);
    expect(log[0].metadata).toEqual({ stockAlertsEnabled: false });
  });

  it('sem clinic:manage: lê (200) mas não altera (403)', async () => {
    await http().get('/clinic/settings').set(auth(receptionist)).expect(200);
    await http().patch('/clinic/settings').set(auth(receptionist)).send({ stockAlertsEnabled: true }).expect(403);
  });

  it('rejeita clinicId, tipo errado e exige login', async () => {
    await http().patch('/clinic/settings').set(auth(a.ownerToken)).send({ clinicId: b.clinicId }).expect(400);
    await http().patch('/clinic/settings').set(auth(a.ownerToken)).send({ stockAlertsEnabled: 'sim' }).expect(400);
    await http().patch('/clinic/settings').send({ stockAlertsEnabled: true }).expect(401);
  });
});
