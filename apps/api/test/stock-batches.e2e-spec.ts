import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDaysISO, todayInZone } from '../src/stock/rules';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Estoque: lotes e validade (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let manager: string;
  let receptionist: string;
  const http = () => request(app.getHttpServer());
  const today = todayInZone('America/Sao_Paulo');
  const inDays = (n: number) => addDaysISO(today, n);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'LA');
    b = await registerClinic(app, 'LB');
    manager = await createStaffAndLogin(app, prisma, a.clinicId, 'MANAGER');
    receptionist = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
  });
  afterAll(async () => {
    await app.close();
  });

  const newItem = async (name: string, t = manager) => (await http().post('/stock/items').set(auth(t)).send({ name }).expect(201)).body as { id: string };
  const mv = (id: string, body: object, t = manager) => http().post(`/stock/items/${id}/movements`).set(auth(t)).send(body);
  const batches = async (id: string, t = manager) => (await http().get(`/stock/items/${id}/batches`).set(auth(t)).expect(200)).body as { id: string; lotCode: string; quantity: number; expiresAt: string | null; expired: boolean; daysLeft: number | null }[];
  const qty = async (id: string) => ((await http().get('/stock/items').set(auth(manager)).expect(200)).body as { id: string; quantity: number }[]).find((i) => i.id === id)!.quantity;

  it('entrada com lote cria o lote; nova entrada no mesmo lote soma; validade divergente é recusada', async () => {
    const item = await newItem('Dipirona');
    await mv(item.id, { type: 'IN', quantity: 10, lotCode: 'L1', expiresAt: inDays(90) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 5, lotCode: 'L1' }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 5, lotCode: 'L1', expiresAt: inDays(90) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 1, lotCode: 'L1', expiresAt: inDays(91) }).expect(409);
    const list = await batches(item.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ lotCode: 'L1', quantity: 20, expiresAt: inDays(90), expired: false, daysLeft: 90 });
    expect(await qty(item.id)).toBe(20);
  });

  it('valida lote e validade na entrada', async () => {
    const item = await newItem('Validação');
    await mv(item.id, { type: 'IN', quantity: 1, expiresAt: inDays(10) }).expect(400); // validade sem lote
    await mv(item.id, { type: 'IN', quantity: 1, lotCode: 'X', expiresAt: inDays(-1) }).expect(400); // já vencido
    await mv(item.id, { type: 'IN', quantity: 1, lotCode: 'X', expiresAt: '2027-02-30x' }).expect(400);
    await mv(item.id, { type: 'IN', quantity: 1, lotCode: 'X', expiresAt: '2027-13-45' }).expect(400);
    await mv(item.id, { type: 'OUT', quantity: 1, lotCode: 'X' }).expect(400); // lote só na entrada
    await mv(item.id, { type: 'IN', quantity: 1, batchId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    expect(await batches(item.id)).toHaveLength(0);
    expect(await qty(item.id)).toBe(0);
  });

  it('saída sem lote é FEFO: esgota o que vence antes e atravessa lotes, com uma linha por lote', async () => {
    const item = await newItem('Soro');
    await mv(item.id, { type: 'IN', quantity: 5, lotCode: 'TARDE', expiresAt: inDays(200) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 3, lotCode: 'CEDO', expiresAt: inDays(20) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 4 }).expect(201); // sem lote
    const out = await mv(item.id, { type: 'OUT', quantity: 6 }).expect(201);
    expect(out.body).toMatchObject({ type: 'OUT', delta: -6, balanceAfter: 6 });
    expect(out.body.movements).toHaveLength(2);
    const byLot = Object.fromEntries((await batches(item.id)).map((x) => [x.lotCode, x.quantity]));
    expect(byLot).toEqual({ TARDE: 2 }); // CEDO zerou e sai da lista
    expect(await qty(item.id)).toBe(6); // 2 do lote + 4 sem lote
    // próxima saída consome o resto do lote e só então o saldo sem lote
    await mv(item.id, { type: 'OUT', quantity: 3 }).expect(201);
    expect(await batches(item.id)).toEqual([]);
    expect(await qty(item.id)).toBe(3);
  });

  it('lote vencido nunca sai sozinho; o descarte é saída explícita no lote', async () => {
    const item = await newItem('Vacina');
    await mv(item.id, { type: 'IN', quantity: 4, lotCode: 'VELHO', expiresAt: inDays(5) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 2, lotCode: 'NOVO', expiresAt: inDays(300) }).expect(201);
    // envelhece o lote no banco (a API recusa entrada de lote já vencido)
    await prisma.tenantTx(a.clinicId, (tx) => tx.stockBatch.updateMany({ where: { itemId: item.id, lotCode: 'VELHO' }, data: { expiresAt: new Date(`${inDays(-2)}T00:00:00Z`) } }));

    const res = await mv(item.id, { type: 'OUT', quantity: 3 }).expect(422);
    expect(res.body.message).toMatch(/2 utilizável/);
    expect(res.body.message).toMatch(/vencidos/);
    await mv(item.id, { type: 'OUT', quantity: 2 }).expect(201); // só o NOVO
    expect(await qty(item.id)).toBe(4);

    const velho = (await batches(item.id)).find((x) => x.lotCode === 'VELHO')!;
    expect(velho).toMatchObject({ expired: true, daysLeft: -2 });
    const discard = await mv(item.id, { type: 'OUT', quantity: 4, batchId: velho.id, reason: 'Descarte por validade' }).expect(201);
    expect(discard.body).toMatchObject({ delta: -4, balanceAfter: 0 });
    expect(await qty(item.id)).toBe(0);
  });

  it('saída em lote específico respeita o saldo do lote', async () => {
    const item = await newItem('Gel');
    await mv(item.id, { type: 'IN', quantity: 3, lotCode: 'A', expiresAt: inDays(50) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 9, lotCode: 'B', expiresAt: inDays(60) }).expect(201);
    const [la] = await batches(item.id);
    const res = await mv(item.id, { type: 'OUT', quantity: 4, batchId: la.id }).expect(422);
    expect(res.body.message).toMatch(/lote A: há 3/);
    expect(await qty(item.id)).toBe(12);
  });

  it('ajuste por lote muda o lote e o item; ajuste do item não fica abaixo do total em lotes', async () => {
    const item = await newItem('Curativo');
    await mv(item.id, { type: 'IN', quantity: 10, lotCode: 'A', expiresAt: inDays(50) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 5 }).expect(201); // sem lote; total 15
    const [la] = await batches(item.id);
    const adj = await mv(item.id, { type: 'ADJUST', quantity: 8, batchId: la.id, reason: 'Contagem' }).expect(201);
    expect(adj.body).toMatchObject({ delta: -2, balanceAfter: 13 });
    expect((await batches(item.id))[0].quantity).toBe(8);
    await mv(item.id, { type: 'ADJUST', quantity: 7 }).expect(422); // 7 < 8 em lotes
    await mv(item.id, { type: 'ADJUST', quantity: 9 }).expect(201); // 8 em lote + 1 sem lote
    expect(await qty(item.id)).toBe(9);
    await mv(item.id, { type: 'ADJUST', quantity: 8, batchId: la.id }).expect(400); // igual ao atual
  });

  it('o livro-razão fecha: soma das variações = saldo, e lotes + sem lote = saldo', async () => {
    const item = await newItem('Fechamento');
    await mv(item.id, { type: 'IN', quantity: 7, lotCode: 'A', expiresAt: inDays(30) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 6, lotCode: 'B', expiresAt: inDays(40) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 2 }).expect(201);
    await mv(item.id, { type: 'OUT', quantity: 9 }).expect(201);
    const sum = await prisma.tenantTx(a.clinicId, async (tx) => ({
      ledger: (await tx.stockMovement.aggregate({ where: { itemId: item.id }, _sum: { delta: true } }))._sum.delta,
      batchTotal: (await tx.stockBatch.aggregate({ where: { itemId: item.id }, _sum: { quantity: true } }))._sum.quantity,
    }));
    const total = await qty(item.id);
    expect(sum.ledger).toBe(total);
    expect(sum.batchTotal!).toBeLessThanOrEqual(total);
  });

  it('saídas FEFO simultâneas não consomem o mesmo saldo duas vezes', async () => {
    const item = await newItem('Concorrência');
    await mv(item.id, { type: 'IN', quantity: 6, lotCode: 'A', expiresAt: inDays(30) }).expect(201);
    await mv(item.id, { type: 'IN', quantity: 6, lotCode: 'B', expiresAt: inDays(60) }).expect(201);
    const results = await Promise.all(Array.from({ length: 16 }, () => mv(item.id, { type: 'OUT', quantity: 1 })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(12);
    expect(results.filter((r) => r.status === 422)).toHaveLength(4);
    expect(await qty(item.id)).toBe(0);
    expect(await batches(item.id)).toEqual([]);
  });

  it('alerta de vencimento: lista lotes na janela e os já vencidos, em ordem, sem itens inativos', async () => {
    const x = await newItem('Alerta X');
    const y = await newItem('Alerta Y');
    await mv(x.id, { type: 'IN', quantity: 2, lotCode: 'X-PERTO', expiresAt: inDays(10) }).expect(201);
    await mv(x.id, { type: 'IN', quantity: 2, lotCode: 'X-LONGE', expiresAt: inDays(120) }).expect(201);
    await mv(y.id, { type: 'IN', quantity: 2, lotCode: 'Y-HOJE', expiresAt: inDays(0) }).expect(201);
    await mv(y.id, { type: 'IN', quantity: 2, lotCode: 'Y-VENC', expiresAt: inDays(3) }).expect(201);
    await prisma.tenantTx(a.clinicId, (tx) => tx.stockBatch.updateMany({ where: { itemId: y.id, lotCode: 'Y-VENC' }, data: { expiresAt: new Date(`${inDays(-1)}T00:00:00Z`) } }));

    const res = await http().get('/stock/expiring?days=30').set(auth(receptionist)).expect(200);
    const mine = res.body.filter((r: { itemId: string }) => [x.id, y.id].includes(r.itemId)) as { lotCode: string; expired: boolean; itemName: string }[];
    expect(mine.map((r) => r.lotCode)).toEqual(['Y-VENC', 'Y-HOJE', 'X-PERTO']);
    expect(mine[0]).toMatchObject({ expired: true, itemName: 'Alerta Y' });
    expect(mine[1].expired).toBe(false); // vence hoje, ainda utilizável
    const only0 = (await http().get('/stock/expiring?days=0').set(auth(manager)).expect(200)).body.map((r: { lotCode: string }) => r.lotCode);
    expect(only0).toEqual(expect.arrayContaining(['Y-VENC', 'Y-HOJE']));
    expect(only0).not.toContain('X-PERTO');

    await http().patch(`/stock/items/${y.id}`).set(auth(manager)).send({ active: false }).expect(200);
    const after = (await http().get('/stock/expiring?days=30').set(auth(manager)).expect(200)).body.map((r: { lotCode: string }) => r.lotCode);
    expect(after).not.toContain('Y-HOJE');
    await http().get('/stock/expiring?days=999').set(auth(manager)).expect(400);
  });

  it('isolamento e permissões: B não vê nem usa lotes de A; recepção só consulta', async () => {
    const item = await newItem('Só da A lotes');
    await mv(item.id, { type: 'IN', quantity: 5, lotCode: 'SEC', expiresAt: inDays(15) }).expect(201);
    const [lot] = await batches(item.id);
    await http().get(`/stock/items/${item.id}/batches`).set(auth(b.ownerToken)).expect(404);
    const bItem = (await http().post('/stock/items').set(auth(b.ownerToken)).send({ name: 'Item da B' }).expect(201)).body;
    await mv(bItem.id, { type: 'IN', quantity: 5 }, b.ownerToken).expect(201);
    await mv(bItem.id, { type: 'OUT', quantity: 1, batchId: lot.id }, b.ownerToken).expect(404); // lote de outra clínica
    const expiringB = (await http().get('/stock/expiring?days=365').set(auth(b.ownerToken)).expect(200)).body;
    expect(JSON.stringify(expiringB)).not.toContain('SEC');
    expect((await batches(item.id))[0].quantity).toBe(5);
    await mv(item.id, { type: 'IN', quantity: 1, lotCode: 'Z' }, receptionist).expect(403);
    await http().get(`/stock/items/${item.id}/batches`).set(auth(receptionist)).expect(200);
  });
});
