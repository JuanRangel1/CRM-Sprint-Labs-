import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { PLAN_LIMITS } from '../src/plans/plans';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('laudo '.repeat(20))]);

describe('Planos, limites e plataforma (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let root: string;
  let storageDir: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'crm-e2e-plans-'));
    process.env.STORAGE_DIR = storageDir;
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'PA');
    b = await registerClinic(app, 'PB');
    await prisma.user.create({
      data: { email: 'root-plans@plataforma.com', name: 'Root', role: 'SUPER_ADMIN', passwordHash: await bcrypt.hash('Senha1234', 4) },
    });
    root = (await http().post('/auth/login').send({ email: 'root-plans@plataforma.com', password: 'Senha1234' }).expect(200)).body.accessToken;
  });
  afterAll(async () => {
    await app.close();
    rmSync(storageDir, { recursive: true, force: true });
    delete process.env.STORAGE_DIR;
  });

  const setClinic = (id: string, data: object) => prisma.clinic.update({ where: { id }, data });
  const seedPatients = (clinicId: string, n: number) =>
    prisma.tenantTx(clinicId, (tx) => tx.patient.createMany({ data: Array.from({ length: n }, (_, i) => ({ clinicId, name: `Seed ${i}` })) }));

  describe('GET /plan', () => {
    it('mostra plano, uso e limites da própria clínica', async () => {
      const res = await http().get('/plan').set(auth(a.ownerToken)).expect(200);
      expect(res.body).toMatchObject({ plan: 'TRIAL', trialExpired: false });
      expect(res.body.usage.users).toEqual({ used: 1, limit: PLAN_LIMITS.TRIAL.users });
      expect(res.body.usage.patients).toEqual({ used: 0, limit: PLAN_LIMITS.TRIAL.patients });
      expect(res.body.trialEndsAt).toBeTruthy();
    });
    it('exige login', async () => {
      await http().get('/plan').expect(401);
    });
    it('o uso de uma clínica não vaza para outra', async () => {
      await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Só da A' }).expect(201);
      const resB = await http().get('/plan').set(auth(b.ownerToken)).expect(200);
      expect(resB.body.usage.patients.used).toBe(0);
    });
  });

  describe('limites (402)', () => {
    it('pacientes: bloqueia ao exceder o limite, mas leitura e edição continuam', async () => {
      const limit = PLAN_LIMITS.TRIAL.patients!;
      const used = (await http().get('/plan').set(auth(a.ownerToken))).body.usage.patients.used as number;
      await seedPatients(a.clinicId, limit - used);
      const blocked = await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Excedente' }).expect(402);
      expect(blocked.body).toMatchObject({ code: 'PLAN_LIMIT', resource: 'patients', limit });
      // B não é afetada
      await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Livre' }).expect(201);
      // leitura segue funcionando
      await http().get('/patients').set(auth(a.ownerToken)).expect(200);
    });

    it('limite não é ultrapassado por criações simultâneas', async () => {
      // A clínica C fica a 3 do limite de profissionais; 8 requisições paralelas → exatamente 3 passam.
      const c = await registerClinic(app, 'PC');
      const limit = PLAN_LIMITS.TRIAL.professionals!;
      const results = await Promise.all(
        Array.from({ length: limit + 5 }, (_, i) =>
          http().post('/professionals').set(auth(c.ownerToken)).send({ name: `Dr. ${i}`, specialty: 'Clínica geral' }),
        ),
      );
      const codes = results.map((r) => r.status);
      expect(codes.filter((s) => s === 201)).toHaveLength(limit);
      expect(codes.filter((s) => s === 402)).toHaveLength(5);
      expect((await http().get('/plan').set(auth(c.ownerToken))).body.usage.professionals.used).toBe(limit);
    });

    it('usuários: convite bloqueado no limite e nada é criado', async () => {
      const c = await registerClinic(app, 'PU');
      const limit = PLAN_LIMITS.TRIAL.users!;
      for (let i = 0; i < limit - 1; i++) {
        await http().post('/users/invite').set(auth(c.ownerToken)).send({ name: `Func ${i}`, email: `func-${i}-${c.clinicId}@example.com`, role: 'RECEPTIONIST' }).expect(201);
      }
      const res = await http().post('/users/invite').set(auth(c.ownerToken)).send({ name: 'Extra', email: `extra-${c.clinicId}@example.com`, role: 'RECEPTIONIST' }).expect(402);
      expect(res.body.resource).toBe('users');
      expect(await prisma.user.count({ where: { email: `extra-${c.clinicId}@example.com` } })).toBe(0);
    });

    it('armazenamento: upload que estoura a cota é recusado e não deixa arquivo órfão', async () => {
      const c = await registerClinic(app, 'PS');
      const doctor = await createStaffAndLogin(app, prisma, c.clinicId, 'PROFESSIONAL');
      const patientId = (await http().post('/patients').set(auth(c.ownerToken)).send({ name: 'Paciente Cota' }).expect(201)).body.id;
      await prisma.tenantTx(c.clinicId, (tx) =>
        tx.recordAttachment.create({
          data: {
            clinicId: c.clinicId,
            patientId,
            fileName: 'grande.pdf',
            mimeType: 'application/pdf',
            sizeBytes: PLAN_LIMITS.TRIAL.storageBytes! - 10,
            sha256: 'x'.repeat(64),
            storageKey: `${c.clinicId}/seed`,
          },
        }),
      );
      const res = await http().post(`/patients/${patientId}/attachments`).set(auth(doctor)).attach('file', PDF, { filename: 'laudo.pdf' }).expect(402);
      expect(res.body.resource).toBe('storageBytes');
      expect(await prisma.tenantTx(c.clinicId, (tx) => tx.recordAttachment.count({ where: { clinicId: c.clinicId } }))).toBe(1);
    });

    it('teste vencido bloqueia criações, mas não leituras', async () => {
      const c = await registerClinic(app, 'PT');
      await setClinic(c.clinicId, { trialEndsAt: new Date(Date.now() - 1000) });
      const res = await http().post('/patients').set(auth(c.ownerToken)).send({ name: 'Tarde demais' }).expect(402);
      expect(res.body.code).toBe('TRIAL_EXPIRED');
      await http().post('/professionals').set(auth(c.ownerToken)).send({ name: 'Dr. Xavier', specialty: 'Clínica geral' }).expect(402);
      await http().get('/patients').set(auth(c.ownerToken)).expect(200);
      expect((await http().get('/plan').set(auth(c.ownerToken))).body.trialExpired).toBe(true);
    });

    it('plano pago ignora a data do teste e ENTERPRISE não tem limite de pacientes', async () => {
      const c = await registerClinic(app, 'PE');
      await setClinic(c.clinicId, { plan: 'ENTERPRISE', trialEndsAt: new Date(Date.now() - 1000) });
      await seedPatients(c.clinicId, PLAN_LIMITS.TRIAL.patients! + 1);
      await http().post('/patients').set(auth(c.ownerToken)).send({ name: 'Sem limite' }).expect(201);
      const plan = (await http().get('/plan').set(auth(c.ownerToken))).body;
      expect(plan.usage.patients.limit).toBeNull();
      expect(plan.trialExpired).toBe(false);
    });
  });

  describe('API da plataforma', () => {
    it('superadmin lista clínicas com uso (só contagens)', async () => {
      const res = await http().get('/platform/clinics?pageSize=100').set(auth(root)).expect(200);
      const mine = res.body.items.find((c: { id: string }) => c.id === a.clinicId);
      expect(mine).toMatchObject({ plan: 'TRIAL', status: 'ACTIVE' });
      expect(mine.usage.patients).toBeGreaterThan(0);
      expect(res.body.total).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(res.body)).not.toContain('Só da A'); // nada de conteúdo de pacientes
    });

    it('filtra por plano e busca por nome', async () => {
      const byName = await http().get('/platform/clinics?q=PB').set(auth(root)).expect(200);
      expect(byName.body.items.every((c: { name: string }) => /PB/i.test(c.name))).toBe(true);
      const byPlan = await http().get('/platform/clinics?plan=ENTERPRISE').set(auth(root)).expect(200);
      expect(byPlan.body.items.every((c: { plan: string }) => c.plan === 'ENTERPRISE')).toBe(true);
    });

    it('altera o plano, que passa a valer na hora, e registra auditoria', async () => {
      await http().patch(`/platform/clinics/${a.clinicId}`).set(auth(root)).send({ plan: 'STARTER', trialEndsAt: null }).expect(200);
      expect((await http().get('/plan').set(auth(a.ownerToken))).body.plan).toBe('STARTER');
      // A estava no limite do TRIAL (100); no STARTER (1000) volta a poder cadastrar
      await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Depois do upgrade' }).expect(201);
      const log = await prisma.auditLog.findFirst({ where: { clinicId: a.clinicId, action: 'platform.clinic_updated' } });
      expect(log?.metadata).toMatchObject({ from: { plan: 'TRIAL' }, to: { plan: 'STARTER' } });
    });

    it('suspender derruba o acesso da clínica; reativar devolve', async () => {
      await http().patch(`/platform/clinics/${b.clinicId}`).set(auth(root)).send({ status: 'SUSPENDED' }).expect(200);
      await http().get('/patients').set(auth(b.ownerToken)).expect(403);
      await http().patch(`/platform/clinics/${b.clinicId}`).set(auth(root)).send({ status: 'ACTIVE' }).expect(200);
      await http().get('/patients').set(auth(b.ownerToken)).expect(200);
    });

    it('valida entrada', async () => {
      await http().patch(`/platform/clinics/${a.clinicId}`).set(auth(root)).send({}).expect(400);
      await http().patch(`/platform/clinics/${a.clinicId}`).set(auth(root)).send({ plan: 'GRATIS' }).expect(400);
      await http().patch(`/platform/clinics/${a.clinicId}`).set(auth(root)).send({ plan: 'PRO', clinicId: 'x' }).expect(400);
      await http().patch('/platform/clinics/00000000-0000-4000-8000-000000000000').set(auth(root)).send({ plan: 'PRO' }).expect(404);
    });

    it('nenhum papel de clínica acessa a plataforma, nem com permissões extras', async () => {
      await http().get('/platform/clinics').set(auth(a.ownerToken)).expect(403);
      await http().patch(`/platform/clinics/${b.clinicId}`).set(auth(a.ownerToken)).send({ plan: 'ENTERPRISE' }).expect(403);
      const admin = await createStaffAndLogin(app, prisma, a.clinicId, 'ADMIN', ['platform:manage']);
      await http().get('/platform/clinics').set(auth(admin)).expect(403);
      await http().get('/platform/clinics').expect(401);
      expect((await prisma.clinic.findUniqueOrThrow({ where: { id: b.clinicId } })).plan).toBe('TRIAL');
    });

    it('superadmin continua sem acesso a dados de clínica', async () => {
      await http().get('/patients').set(auth(root)).expect(403);
      await http().get('/plan').set(auth(root)).expect(403);
    });
  });
});
