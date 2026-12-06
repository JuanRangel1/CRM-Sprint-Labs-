import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, registerClinic, resetDb, Tenant } from './helpers';

/**
 * Segunda barreira: o Postgres recusa o acesso entre clínicas MESMO que o código
 * esqueça o filtro `clinicId`. Só faz sentido com um papel sem BYPASSRLS (crm_app);
 * como superusuário a RLS é ignorada e o grupo é pulado.
 */
describe('Row-Level Security (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let enforced = false;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    const [{ bypass }] = await prisma.$queryRaw<{ bypass: boolean }[]>`
      SELECT (rolsuper OR rolbypassrls) AS bypass FROM pg_roles WHERE rolname = current_user`;
    enforced = !bypass;
    a = await registerClinic(app, 'RA');
    b = await registerClinic(app, 'RB');
    await prisma.tenantTx(a.clinicId, (tx) => tx.patient.create({ data: { clinicId: a.clinicId, name: 'Paciente RA' } }));
    await prisma.tenantTx(b.clinicId, (tx) => tx.patient.create({ data: { clinicId: b.clinicId, name: 'Paciente RB' } }));
  });

  afterAll(async () => {
    await app.close();
  });

  const run = (name: string, fn: () => Promise<void>) =>
    it(name, async () => {
      if (!enforced) return console.warn('RLS não verificada: conectado como superusuário/BYPASSRLS');
      await fn();
    });

  run('sem contexto de clínica não enxerga nenhuma linha (default-deny)', async () => {
    expect(await prisma.patient.count()).toBe(0);
  });

  run('convênios também ficam atrás do RLS', async () => {
    await prisma.tenantTx(a.clinicId, (tx) => tx.insurance.create({ data: { clinicId: a.clinicId, name: 'Conv RA' } }));
    await prisma.tenantTx(b.clinicId, (tx) => tx.insurance.create({ data: { clinicId: b.clinicId, name: 'Conv RB' } }));
    expect(await prisma.insurance.count()).toBe(0);
    const own = await prisma.tenantTx(a.clinicId, (tx) => tx.insurance.findMany());
    expect(own.map((i) => i.name)).toEqual(['Conv RA']);
    await expect(prisma.tenantTx(a.clinicId, (tx) => tx.insurance.create({ data: { clinicId: b.clinicId, name: 'Invasor' } }))).rejects.toThrow();
  });

  run('estoque e livro-razão também ficam atrás do RLS', async () => {
    const item = await prisma.tenantTx(a.clinicId, (tx) => tx.stockItem.create({ data: { clinicId: a.clinicId, name: 'Luva RA' } }));
    await prisma.tenantTx(b.clinicId, (tx) => tx.stockItem.create({ data: { clinicId: b.clinicId, name: 'Luva RB' } }));
    await prisma.tenantTx(a.clinicId, (tx) =>
      tx.stockMovement.create({ data: { clinicId: a.clinicId, itemId: item.id, type: 'IN', delta: 1, balanceAfter: 1 } }),
    );
    expect(await prisma.stockItem.count()).toBe(0);
    expect(await prisma.stockMovement.count()).toBe(0);
    expect((await prisma.tenantTx(b.clinicId, (tx) => tx.stockMovement.findMany())).length).toBe(0);
    await expect(prisma.tenantTx(b.clinicId, (tx) => tx.stockItem.create({ data: { clinicId: a.clinicId, name: 'Invasor' } }))).rejects.toThrow();
  });

  run('guias de convênio também ficam atrás do RLS', async () => {
    const mk = async (t: typeof a, tag: string) =>
      prisma.tenantTx(t.clinicId, async (tx) => {
        const insurance = await tx.insurance.create({ data: { clinicId: t.clinicId, name: `Guia ${tag}` } });
        const patient = await tx.patient.create({ data: { clinicId: t.clinicId, name: `Pac guia ${tag}`, insuranceId: insurance.id } });
        return tx.insuranceClaim.create({ data: { clinicId: t.clinicId, insuranceId: insurance.id, patientId: patient.id, competence: '2026-11', serviceDate: new Date('2026-11-01T00:00:00Z'), description: 'x', amountCents: 100 } });
      });
    const claimA = await mk(a, 'A');
    await mk(b, 'B');
    expect(await prisma.insuranceClaim.count()).toBe(0);
    expect((await prisma.tenantTx(a.clinicId, (tx) => tx.insuranceClaim.findMany())).map((c) => c.id)).toEqual([claimA.id]);
    await expect(prisma.tenantTx(b.clinicId, (tx) => tx.insuranceClaim.create({ data: { clinicId: a.clinicId, insuranceId: claimA.insuranceId, patientId: claimA.patientId, competence: '2026-11', serviceDate: new Date('2026-11-01T00:00:00Z'), description: 'invasor', amountCents: 1 } }))).rejects.toThrow();
    // o banco também recusa valor pago maior que o cobrado
    await expect(prisma.tenantTx(a.clinicId, (tx) => tx.insuranceClaim.update({ where: { id: claimA.id }, data: { paidAmountCents: 999 } }))).rejects.toThrow();
    // limpa o que este teste criou, para não interferir nos demais
    for (const t of [a, b]) {
      await prisma.tenantTx(t.clinicId, async (tx) => {
        await tx.insuranceClaim.deleteMany({});
        await tx.patient.deleteMany({ where: { name: { startsWith: 'Pac guia' } } });
        await tx.insurance.deleteMany({ where: { name: { startsWith: 'Guia ' } } });
      });
    }
  });

  run('com o contexto de A, `findMany` SEM filtro devolve só dados de A', async () => {
    const rows = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.findMany());
    expect(rows.map((r) => r.name)).toEqual(['Paciente RA']);
  });

  run('A não grava linha com clinicId de B (WITH CHECK)', async () => {
    await expect(
      prisma.tenantTx(a.clinicId, (tx) => tx.patient.create({ data: { clinicId: b.clinicId, name: 'Invasor' } })),
    ).rejects.toThrow();
  });

  run('A não altera nem apaga dados de B, mesmo sem filtro', async () => {
    const upd = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.updateMany({ data: { name: 'Hack' } }));
    const del = await prisma.tenantTx(a.clinicId, (tx) => tx.patient.deleteMany({}));
    expect(upd.count).toBe(1); // só a própria linha
    expect(del.count).toBe(1);
    const stillB = await prisma.tenantTx(b.clinicId, (tx) => tx.patient.findMany());
    expect(stillB.map((r) => r.name)).toEqual(['Paciente RB']);
  });
});
