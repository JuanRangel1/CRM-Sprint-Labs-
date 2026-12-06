import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Financeiro (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let financeToken: string;
  const http = () => request(app.getHttpServer());
  const base = { type: 'INCOME', description: 'Consulta particular', category: 'Consultas', amountCents: 25000, dueDate: '2026-11-10' };

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'FA');
    b = await registerClinic(app, 'FB');
    financeToken = await createStaffAndLogin(app, prisma, a.clinicId, 'FINANCE');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissões', () => {
    it('financeiro e proprietário acessam; recepcionista, profissional e anônimo não', async () => {
      await http().get('/finance/summary?month=2026-11').set(auth(financeToken)).expect(200);
      await http().get('/finance/summary?month=2026-11').set(auth(a.ownerToken)).expect(200);

      const reception = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      const doctor = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');
      for (const token of [reception, doctor]) {
        await http().get('/finance/summary?month=2026-11').set(auth(token)).expect(403);
        await http().get('/finance/transactions').set(auth(token)).expect(403);
        await http().post('/finance/transactions').set(auth(token)).send(base).expect(403);
      }
      await http().get('/finance/transactions').expect(401);
    });
  });

  describe('lançamentos e resumo', () => {
    it('cria lançamentos e o resumo do mês bate, em centavos', async () => {
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, status: 'PAID', paymentMethod: 'PIX' }).expect(201);
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, amountCents: 15050 }).expect(201); // a receber
      await http()
        .post('/finance/transactions')
        .set(auth(financeToken))
        .send({ type: 'EXPENSE', description: 'Aluguel', category: 'Fixas', amountCents: 8000, dueDate: '2026-11-05', status: 'PAID' })
        .expect(201);
      await http()
        .post('/finance/transactions')
        .set(auth(financeToken))
        .send({ type: 'EXPENSE', description: 'Insumos', category: 'Variáveis', amountCents: 3000, dueDate: '2026-11-20' })
        .expect(201);
      // fora do mês: não entra
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, dueDate: '2026-12-01', amountCents: 99999 }).expect(201);

      const s = (await http().get('/finance/summary?month=2026-11').set(auth(financeToken)).expect(200)).body;
      expect(s.receivedCents).toBe(25000);
      expect(s.toReceiveCents).toBe(15050);
      expect(s.paidCents).toBe(8000);
      expect(s.toPayCents).toBe(3000);
      expect(s.balanceCents).toBe(17000);
      expect(s.projectedCents).toBe(17000 + 15050 - 3000);
    });

    it('limites de mês: vencimento em 30/11 entra em novembro, 01/12 só em dezembro', async () => {
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, dueDate: '2026-11-30', amountCents: 111 }).expect(201);
      const nov = (await http().get('/finance/transactions?month=2026-11&pageSize=100').set(auth(financeToken)).expect(200)).body;
      const dec = (await http().get('/finance/transactions?month=2026-12&pageSize=100').set(auth(financeToken)).expect(200)).body;
      expect(nov.items.some((t: { amountCents: number }) => t.amountCents === 111)).toBe(true);
      expect(dec.items.some((t: { amountCents: number }) => t.amountCents === 111)).toBe(false);
      expect(dec.items.some((t: { amountCents: number }) => t.amountCents === 99999)).toBe(true);
    });

    it('rejeita valores inválidos: zero, negativo, decimal, acima do teto, campos extras', async () => {
      for (const amountCents of [0, -5, 10.5, 100_000_001]) {
        await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, amountCents }).expect(400);
      }
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, clinicId: b.clinicId }).expect(400);
      await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, dueDate: '2026-02-31' }).expect(400);
      await http().get('/finance/summary?month=2026-13').set(auth(financeToken)).expect(400);
    });
  });

  describe('trilha: pago é travado e nada é apagado', () => {
    it('marcar como pago grava paidAt; depois não altera valor nem volta a pendente', async () => {
      const created = (await http().post('/finance/transactions').set(auth(financeToken)).send(base).expect(201)).body;
      const paid = (await http().patch(`/finance/transactions/${created.id}`).set(auth(financeToken)).send({ status: 'PAID', paymentMethod: 'CASH' }).expect(200)).body;
      expect(paid.status).toBe('PAID');
      expect(paid.paidAt).not.toBeNull();

      await http().patch(`/finance/transactions/${created.id}`).set(auth(financeToken)).send({ amountCents: 1 }).expect(400);
      await http().patch(`/finance/transactions/${created.id}`).set(auth(financeToken)).send({ status: 'PENDING' }).expect(400);
    });

    it('estorno = cancelar; cancelado sai dos totais e é definitivo', async () => {
      const before = (await http().get('/finance/summary?month=2026-11').set(auth(financeToken)).expect(200)).body.receivedCents;
      const created = (await http().post('/finance/transactions').set(auth(financeToken)).send({ ...base, status: 'PAID', amountCents: 7777 }).expect(201)).body;
      const mid = (await http().get('/finance/summary?month=2026-11').set(auth(financeToken)).expect(200)).body.receivedCents;
      expect(mid).toBe(before + 7777);

      await http().patch(`/finance/transactions/${created.id}`).set(auth(financeToken)).send({ status: 'CANCELED' }).expect(200);
      const after = (await http().get('/finance/summary?month=2026-11').set(auth(financeToken)).expect(200)).body.receivedCents;
      expect(after).toBe(before);
      await http().patch(`/finance/transactions/${created.id}`).set(auth(financeToken)).send({ status: 'PAID' }).expect(400);
    });

    it('não existe rota de exclusão', async () => {
      const list = (await http().get('/finance/transactions').set(auth(financeToken)).expect(200)).body;
      await http().delete(`/finance/transactions/${list.items[0].id}`).set(auth(financeToken)).expect(404);
    });

    it('criação e alterações ficam na auditoria', async () => {
      const logs = await prisma.auditLog.findMany({ where: { clinicId: a.clinicId, action: { startsWith: 'finance.' } } });
      expect(logs.some((l) => l.action === 'finance.created')).toBe(true);
      expect(logs.some((l) => l.action === 'finance.updated')).toBe(true);
    });
  });

  describe('isolamento entre clínicas', () => {
    it('B não vê, altera nem soma lançamentos de A', async () => {
      const own = (await http().post('/finance/transactions').set(auth(b.ownerToken)).send({ ...base, amountCents: 500 }).expect(201)).body;
      const listB = (await http().get('/finance/transactions?pageSize=100').set(auth(b.ownerToken)).expect(200)).body;
      expect(listB.items.map((t: { id: string }) => t.id)).toEqual([own.id]);

      const summaryB = (await http().get('/finance/summary?month=2026-11').set(auth(b.ownerToken)).expect(200)).body;
      expect(summaryB.toReceiveCents).toBe(500);
      expect(summaryB.receivedCents).toBe(0);

      const listA = (await http().get('/finance/transactions').set(auth(financeToken)).expect(200)).body;
      const foreignId = listA.items[0].id;
      await http().patch(`/finance/transactions/${foreignId}`).set(auth(b.ownerToken)).send({ status: 'CANCELED' }).expect(404);
      const row = await prisma.tenantTx(a.clinicId, (tx) => tx.financialTransaction.findUniqueOrThrow({ where: { id: foreignId } }));
      expect(row.status).not.toBe('CANCELED');
    });

    it('não vincula lançamento a paciente ou agendamento de outra clínica', async () => {
      const patientA = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente A' }).expect(201)).body.id;
      await http().post('/finance/transactions').set(auth(b.ownerToken)).send({ ...base, patientId: patientA }).expect(400);
      await http()
        .post('/finance/transactions')
        .set(auth(b.ownerToken))
        .send({ ...base, appointmentId: '00000000-0000-4000-8000-000000000000' })
        .expect(400);
    });
  });
});
