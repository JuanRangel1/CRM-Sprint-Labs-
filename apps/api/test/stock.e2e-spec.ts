import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Estoque (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let manager: string;
  let receptionist: string;
  let finance: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'EA');
    b = await registerClinic(app, 'EB');
    manager = await createStaffAndLogin(app, prisma, a.clinicId, 'MANAGER');
    receptionist = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
    finance = await createStaffAndLogin(app, prisma, a.clinicId, 'FINANCE');
  });
  afterAll(async () => {
    await app.close();
  });

  const newItem = async (t: string, name: string, extra: object = {}) =>
    (await http().post('/stock/items').set(auth(t)).send({ name, ...extra }).expect(201)).body as { id: string };
  const move = (t: string, id: string, type: string, quantity: number, reason?: string) =>
    http().post(`/stock/items/${id}/movements`).set(auth(t)).send({ type, quantity, reason });
  const qty = async (t: string, id: string) =>
    ((await http().get('/stock/items?includeInactive=true').set(auth(t)).expect(200)).body as { id: string; quantity: number }[]).find((i) => i.id === id)!.quantity;

  it('cria item, entrada e saída atualizam o saldo e geram livro-razão com autor', async () => {
    const item = await newItem(manager, 'Luva M', { unit: 'cx', minQuantity: 5 });
    const inn = await move(manager, item.id, 'IN', 20, 'Compra NF 123').expect(201);
    expect(inn.body).toMatchObject({ type: 'IN', delta: 20, balanceAfter: 20, reason: 'Compra NF 123' });
    const out = await move(manager, item.id, 'OUT', 8).expect(201);
    expect(out.body).toMatchObject({ type: 'OUT', delta: -8, balanceAfter: 12 });
    expect(await qty(manager, item.id)).toBe(12);

    const hist = await http().get(`/stock/items/${item.id}/movements`).set(auth(receptionist)).expect(200);
    expect(hist.body.total).toBe(2);
    expect(hist.body.items[0]).toMatchObject({ type: 'OUT', balanceAfter: 12, userName: expect.any(String) });
    expect(JSON.stringify(hist.body)).not.toContain('@'); // nunca e-mail
  });

  it('saída acima do saldo é recusada (422) e nada muda', async () => {
    const item = await newItem(manager, 'Seringa');
    await move(manager, item.id, 'IN', 3).expect(201);
    const res = await move(manager, item.id, 'OUT', 4).expect(422);
    expect(res.body.message).toMatch(/Saldo insuficiente/);
    expect(await qty(manager, item.id)).toBe(3);
    expect(await prisma.tenantTx(a.clinicId, (tx) => tx.stockMovement.count({ where: { itemId: item.id } }))).toBe(1);
  });

  it('saídas simultâneas nunca deixam o saldo negativo', async () => {
    const item = await newItem(manager, 'Gaze');
    await move(manager, item.id, 'IN', 10).expect(201);
    const results = await Promise.all(Array.from({ length: 15 }, () => move(manager, item.id, 'OUT', 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 422)).toHaveLength(5);
    expect(await qty(manager, item.id)).toBe(0);
    const ledger = await prisma.tenantTx(a.clinicId, (tx) => tx.stockMovement.findMany({ where: { itemId: item.id }, orderBy: { createdAt: 'asc' } }));
    expect(ledger.reduce((s, m) => s + m.delta, 0)).toBe(0); // o livro-razão fecha com o saldo
  });

  it('ajuste de inventário define o saldo contado e registra a diferença', async () => {
    const item = await newItem(manager, 'Álcool 70');
    await move(manager, item.id, 'IN', 10).expect(201);
    const adj = await move(manager, item.id, 'ADJUST', 7, 'Contagem mensal').expect(201);
    expect(adj.body).toMatchObject({ type: 'ADJUST', delta: -3, balanceAfter: 7 });
    await move(manager, item.id, 'ADJUST', 7).expect(400); // igual ao atual
    await move(manager, item.id, 'ADJUST', 0).expect(201); // zerar é válido
    expect(await qty(manager, item.id)).toBe(0);
  });

  it('valida entrada: quantidade, tipo e campos proibidos', async () => {
    const item = await newItem(manager, 'Máscara');
    await move(manager, item.id, 'IN', 0).expect(400);
    await move(manager, item.id, 'IN', -5).expect(400);
    await move(manager, item.id, 'IN', 1.5).expect(400);
    await move(manager, item.id, 'ROUBO', 1).expect(400);
    await http().post(`/stock/items/${item.id}/movements`).set(auth(manager)).send({ type: 'IN', quantity: 1, clinicId: b.clinicId }).expect(400);
    await http().post('/stock/items').set(auth(manager)).send({ name: 'X', clinicId: b.clinicId }).expect(400);
    await http().post('/stock/items').set(auth(manager)).send({ name: 'Y', quantity: 999 }).expect(400); // saldo só por movimentação
  });

  it('nome único por clínica; o mesmo nome em outra clínica é permitido', async () => {
    await newItem(manager, 'Esparadrapo');
    await http().post('/stock/items').set(auth(manager)).send({ name: 'Esparadrapo' }).expect(409);
    await newItem(b.ownerToken, 'Esparadrapo');
  });

  it('filtro de estoque baixo só considera itens com mínimo configurado', async () => {
    const low = await newItem(manager, 'Baixo', { minQuantity: 5 });
    await move(manager, low.id, 'IN', 5).expect(201);
    const ok = await newItem(manager, 'Folgado', { minQuantity: 5 });
    await move(manager, ok.id, 'IN', 6).expect(201);
    await newItem(manager, 'SemMinimo'); // saldo 0, mínimo 0: não é "baixo"
    const res = await http().get('/stock/items?lowOnly=true').set(auth(manager)).expect(200);
    const names = res.body.map((i: { name: string }) => i.name);
    expect(names).toContain('Baixo');
    expect(names).not.toContain('Folgado');
    expect(names).not.toContain('SemMinimo');
    expect(res.body.every((i: { low: boolean }) => i.low)).toBe(true);
  });

  it('item inativo some da lista padrão e não aceita movimentação; reativar devolve', async () => {
    const item = await newItem(manager, 'Descontinuado');
    await http().patch(`/stock/items/${item.id}`).set(auth(manager)).send({ active: false }).expect(200);
    expect((await http().get('/stock/items').set(auth(manager)).expect(200)).body.map((i: { id: string }) => i.id)).not.toContain(item.id);
    await move(manager, item.id, 'IN', 1).expect(409);
    await http().patch(`/stock/items/${item.id}`).set(auth(manager)).send({ active: true }).expect(200);
    await move(manager, item.id, 'IN', 1).expect(201);
  });

  it('permissões: recepcionista só consulta; financeiro não vê estoque', async () => {
    const item = await newItem(manager, 'Permissão');
    await http().get('/stock/items').set(auth(receptionist)).expect(200);
    await http().post('/stock/items').set(auth(receptionist)).send({ name: 'Nope' }).expect(403);
    await move(receptionist, item.id, 'IN', 1).expect(403);
    await http().patch(`/stock/items/${item.id}`).set(auth(receptionist)).send({ name: 'Outro' }).expect(403);
    await http().get('/stock/items').set(auth(finance)).expect(403);
    await http().get('/stock/items').expect(401);
  });

  it('isolamento: B não vê, não movimenta nem altera itens de A', async () => {
    const item = await newItem(manager, 'Só da A');
    await move(manager, item.id, 'IN', 4).expect(201);
    const listB = await http().get('/stock/items?includeInactive=true').set(auth(b.ownerToken)).expect(200);
    expect(listB.body.map((i: { id: string }) => i.id)).not.toContain(item.id);
    await move(b.ownerToken, item.id, 'IN', 100).expect(404);
    await move(b.ownerToken, item.id, 'OUT', 1).expect(404);
    await http().patch(`/stock/items/${item.id}`).set(auth(b.ownerToken)).send({ name: 'Hackeado' }).expect(404);
    await http().get(`/stock/items/${item.id}/movements`).set(auth(b.ownerToken)).expect(404);
    expect(await qty(manager, item.id)).toBe(4);
  });

  it('o banco recusa saldo negativo mesmo fora da API', async () => {
    const item = await newItem(manager, 'Constraint');
    await expect(
      prisma.tenantTx(a.clinicId, (tx) => tx.stockItem.updateMany({ where: { id: item.id }, data: { quantity: -1 } })),
    ).rejects.toThrow();
  });
});
