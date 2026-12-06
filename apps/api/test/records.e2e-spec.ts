import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Prontuário (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let patientA: string;
  let patientB: string;
  let doctorToken: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'RA');
    b = await registerClinic(app, 'RB');
    patientA = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente A' }).expect(201)).body.id;
    patientB = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Paciente B' }).expect(201)).body.id;
    doctorToken = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissões', () => {
    it('profissional escreve e lê o prontuário', async () => {
      const created = await http()
        .post(`/patients/${patientA}/records`)
        .set(auth(doctorToken))
        .send({ title: 'Primeira consulta', content: 'Queixa de cefaleia há 3 dias.' })
        .expect(201);
      expect(created.body.author.role).toBe('PROFESSIONAL');

      const list = await http().get(`/patients/${patientA}/records`).set(auth(doctorToken)).expect(200);
      expect(list.body.total).toBe(1);
      expect(list.body.items[0].content).toContain('cefaleia');
    });

    it('proprietário NÃO acessa prontuário por padrão (só com autorização específica)', async () => {
      await http().get(`/patients/${patientA}/records`).set(auth(a.ownerToken)).expect(403);
      await http().post(`/patients/${patientA}/records`).set(auth(a.ownerToken)).send({ content: 'x' }).expect(403);
    });

    it('recepcionista não acessa; com autorização de leitura lê, mas não escreve', async () => {
      const plain = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().get(`/patients/${patientA}/records`).set(auth(plain)).expect(403);

      const authorized = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST', ['medical_records:read']);
      await http().get(`/patients/${patientA}/records`).set(auth(authorized)).expect(200);
      await http().post(`/patients/${patientA}/records`).set(auth(authorized)).send({ content: 'x' }).expect(403);
    });

    it('financeiro e sem token não acessam', async () => {
      const finance = await createStaffAndLogin(app, prisma, a.clinicId, 'FINANCE');
      await http().get(`/patients/${patientA}/records`).set(auth(finance)).expect(403);
      await http().get(`/patients/${patientA}/records`).expect(401);
    });
  });

  describe('isolamento entre clínicas', () => {
    it('profissional da B não lê nem escreve no prontuário de paciente da A (404)', async () => {
      const doctorB = await createStaffAndLogin(app, prisma, b.clinicId, 'PROFESSIONAL');
      await http().get(`/patients/${patientA}/records`).set(auth(doctorB)).expect(404);
      await http().post(`/patients/${patientA}/records`).set(auth(doctorB)).send({ content: 'invasão' }).expect(404);
      const count = await prisma.medicalRecordEntry.count({ where: { content: 'invasão' } });
      expect(count).toBe(0);
    });

    it('a listagem da B nunca contém registros da A', async () => {
      const doctorB = await createStaffAndLogin(app, prisma, b.clinicId, 'PROFESSIONAL');
      await http().post(`/patients/${patientB}/records`).set(auth(doctorB)).send({ content: 'registro da B' }).expect(201);
      const list = await http().get(`/patients/${patientB}/records`).set(auth(doctorB)).expect(200);
      expect(list.body.items.map((i: { content: string }) => i.content)).toEqual(['registro da B']);
    });
  });

  describe('imutabilidade e adendo', () => {
    it('não existem rotas para editar ou apagar um registro', async () => {
      const list = await http().get(`/patients/${patientA}/records`).set(auth(doctorToken)).expect(200);
      const id = list.body.items[0].id;
      await http().patch(`/patients/${patientA}/records/${id}`).set(auth(doctorToken)).send({ content: 'adulterado' }).expect(404);
      await http().delete(`/patients/${patientA}/records/${id}`).set(auth(doctorToken)).expect(404);
    });

    it('correção por adendo preserva o original', async () => {
      const list = await http().get(`/patients/${patientA}/records`).set(auth(doctorToken)).expect(200);
      const original = list.body.items.find((i: { amendsId: string | null }) => !i.amendsId);
      const addendum = await http()
        .post(`/patients/${patientA}/records`)
        .set(auth(doctorToken))
        .send({ title: 'Adendo', content: 'Correção: cefaleia há 5 dias.', amendsId: original.id })
        .expect(201);
      expect(addendum.body.amendsId).toBe(original.id);

      const row = await prisma.tenantTx(a.clinicId, (tx) => tx.medicalRecordEntry.findUniqueOrThrow({ where: { id: original.id } }));
      expect(row.content).toBe('Queixa de cefaleia há 3 dias.');
    });

    it('adendo não pode apontar para registro de outro paciente ou de outra clínica', async () => {
      const doctorB = await createStaffAndLogin(app, prisma, b.clinicId, 'PROFESSIONAL');
      const listB = await http().get(`/patients/${patientB}/records`).set(auth(doctorB)).expect(200);
      const foreignId = listB.body.items[0].id;
      await http()
        .post(`/patients/${patientA}/records`)
        .set(auth(doctorToken))
        .send({ content: 'adendo cruzado', amendsId: foreignId })
        .expect(400);
    });

    it('rejeita conteúdo vazio e campos desconhecidos (clinicId, authorId)', async () => {
      await http().post(`/patients/${patientA}/records`).set(auth(doctorToken)).send({ content: '   ' }).expect(400);
      await http()
        .post(`/patients/${patientA}/records`)
        .set(auth(doctorToken))
        .send({ content: 'ok', authorId: '00000000-0000-0000-0000-000000000000' })
        .expect(400);
    });
  });

  describe('auditoria de acesso', () => {
    it('toda leitura e escrita é registrada, sem copiar o conteúdo clínico', async () => {
      const before = await prisma.auditLog.count({ where: { clinicId: a.clinicId, entityId: patientA, action: { startsWith: 'medical_record.' } } });
      await http().get(`/patients/${patientA}/records`).set(auth(doctorToken)).expect(200);
      await http().post(`/patients/${patientA}/records`).set(auth(doctorToken)).send({ content: 'Retorno sem queixas.' }).expect(201);
      const logs = await prisma.auditLog.findMany({
        where: { clinicId: a.clinicId, entityId: patientA, action: { startsWith: 'medical_record.' } },
        orderBy: { createdAt: 'asc' },
      });
      expect(logs.length).toBe(before + 2);
      expect(logs.some((l) => l.action === 'medical_record.read')).toBe(true);
      expect(logs.some((l) => l.action === 'medical_record.write')).toBe(true);
      expect(JSON.stringify(logs)).not.toContain('Retorno sem queixas');
    });

    it('acesso negado (403) não gera leitura registrada nem expõe dados', async () => {
      const before = await prisma.auditLog.count({ where: { action: 'medical_record.read' } });
      await http().get(`/patients/${patientA}/records`).set(auth(a.ownerToken)).expect(403);
      const after = await prisma.auditLog.count({ where: { action: 'medical_record.read' } });
      expect(after).toBe(before);
    });
  });
});
