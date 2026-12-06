import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

describe('Faturamento por convênio (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let finance: string;
  let reception: string;
  let ins: string;
  let ins2: string;
  let patient: string;
  let patientNoIns: string;
  const http = () => request(app.getHttpServer());
  const body = (o: object = {}) => ({ insuranceId: ins, patientId: patient, serviceDate: '2026-11-10', description: 'Consulta', amountCents: 20_000, ...o });
  const create = (o: object = {}, token = a.ownerToken) => http().post('/billing/claims').set(auth(token)).send(body(o));
  const go = (id: string, o: object, token = a.ownerToken) => http().post(`/billing/claims/${id}/transition`).set(auth(token)).send(o);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'FA');
    b = await registerClinic(app, 'FB');
    finance = await createStaffAndLogin(app, prisma, a.clinicId, 'FINANCE');
    reception = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
    ins = (await http().post('/insurances').set(auth(a.ownerToken)).send({ name: 'Amil' }).expect(201)).body.id;
    ins2 = (await http().post('/insurances').set(auth(a.ownerToken)).send({ name: 'Unimed' }).expect(201)).body.id;
    patient = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Conv', insuranceId: ins }).expect(201)).body.id;
    patientNoIns = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Particular' }).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('cria guia em rascunho com competência derivada e glosa zero', async () => {
    const c = (await create({ procedureCode: '10101012', authorizationNumber: 'AUT-1' }).expect(201)).body;
    expect(c).toMatchObject({ status: 'DRAFT', competence: '2026-11', serviceDate: '2026-11-10', amountCents: 20_000, glosaCents: 0, patient: { name: 'Paciente Conv' }, insurance: { name: 'Amil' } });
    expect(await prisma.auditLog.count({ where: { clinicId: a.clinicId, action: 'billing.claim_created', entityId: c.id } })).toBe(1);
  });

  it('exige que o paciente tenha aquele convênio; convênio e paciente de outra clínica dão 404', async () => {
    await create({ patientId: patientNoIns }).expect(422);
    await create({ insuranceId: ins2 }).expect(422);
    const insB = (await http().post('/insurances').set(auth(b.ownerToken)).send({ name: 'Amil' }).expect(201)).body.id;
    await create({ insuranceId: insB }).expect(404);
    const patB = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Outro' }).expect(201)).body.id;
    await create({ patientId: patB }).expect(404);
  });

  it('valida entrada: valor, data, campos desconhecidos (clinicId) e status inicial não é aceito', async () => {
    await create({ amountCents: 0 }).expect(400);
    await create({ amountCents: 10.5 }).expect(400);
    await create({ serviceDate: '2026-13-40' }).expect(400);
    await create({ clinicId: b.clinicId }).expect(400);
    await create({ status: 'PAID' }).expect(400);
  });

  it('ciclo completo: enviar → pagar parcial gera glosa e auditoria', async () => {
    const id = (await create({ serviceDate: '2026-10-05' }).expect(201)).body.id;
    await go(id, { to: 'PAID', paidAmountCents: 100 }).expect(409); // não paga sem enviar
    const sent = (await go(id, { to: 'SUBMITTED' }).expect(201)).body;
    expect(sent.status).toBe('SUBMITTED');
    expect(sent.submittedAt).toBeTruthy();
    await go(id, { to: 'PAID' }).expect(400); // falta o valor pago
    await go(id, { to: 'PAID', paidAmountCents: 20_001 }).expect(422); // mais que o cobrado
    const paid = (await go(id, { to: 'PAID', paidAmountCents: 15_000 }).expect(201)).body;
    expect(paid).toMatchObject({ status: 'PAID', paidAmountCents: 15_000, glosaCents: 5_000 });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { clinicId: a.clinicId, action: 'billing.claim_paid', entityId: id } });
    expect(log.metadata).toMatchObject({ from: 'SUBMITTED', paidAmountCents: 15_000, glosaCents: 5_000 });
    await go(id, { to: 'SUBMITTED' }).expect(409); // paga é final
    await http().patch(`/billing/claims/${id}`).set(auth(a.ownerToken)).send({ amountCents: 1 }).expect(409); // só rascunho edita
  });

  it('negada exige motivo, mostra glosa total e pode ser reenviada (recurso)', async () => {
    const id = (await create({ serviceDate: '2026-10-06' }).expect(201)).body.id;
    await go(id, { to: 'SUBMITTED' }).expect(201);
    await go(id, { to: 'DENIED' }).expect(400);
    const denied = (await go(id, { to: 'DENIED', denialReason: 'Sem autorização prévia' }).expect(201)).body;
    expect(denied).toMatchObject({ status: 'DENIED', denialReason: 'Sem autorização prévia', glosaCents: 20_000 });
    const again = (await go(id, { to: 'SUBMITTED' }).expect(201)).body;
    expect(again).toMatchObject({ status: 'SUBMITTED', denialReason: null, glosaCents: 0 });
  });

  it('parâmetros de outro status são recusados (400)', async () => {
    const id = (await create({ serviceDate: '2026-10-07' }).expect(201)).body.id;
    await go(id, { to: 'SUBMITTED', paidAmountCents: 10 }).expect(400);
    await go(id, { to: 'SUBMITTED', denialReason: 'x aqui' }).expect(400);
  });

  it('edição só em rascunho; mudar a data muda a competência; cancelada é final', async () => {
    const id = (await create({ serviceDate: '2026-09-30' }).expect(201)).body.id;
    const u = (await http().patch(`/billing/claims/${id}`).set(auth(a.ownerToken)).send({ amountCents: 25_000, serviceDate: '2026-12-01' }).expect(200)).body;
    expect(u).toMatchObject({ amountCents: 25_000, competence: '2026-12' });
    await http().patch(`/billing/claims/${id}`).set(auth(a.ownerToken)).send({}).expect(400);
    await go(id, { to: 'CANCELED' }).expect(201);
    await go(id, { to: 'SUBMITTED' }).expect(409);
    await http().patch(`/billing/claims/${id}`).set(auth(a.ownerToken)).send({ amountCents: 1 }).expect(409);
  });

  it('um envio e uma edição simultâneos não se atropelam: no máximo um vence', async () => {
    const id = (await create({ serviceDate: '2026-08-01' }).expect(201)).body.id;
    const rs = await Promise.all(Array.from({ length: 6 }, () => go(id, { to: 'SUBMITTED' })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(5);
  });

  it('uma consulta só pode ter uma guia, e consulta de outro paciente é recusada', async () => {
    const pro = (await http().post('/professionals').set(auth(a.ownerToken)).send({ name: 'Dra. Guia', specialty: 'Clínica' }).expect(201)).body.id;
    const day = new Date(Date.now() + 86_400_000);
    const start = new Date(day.setUTCHours(13, 0, 0, 0)).toISOString();
    const end = new Date(day.setUTCHours(14, 0, 0, 0)).toISOString();
    const appt = (await http().post('/appointments').set(auth(a.ownerToken)).send({ patientId: patient, professionalId: pro, startsAt: start, endsAt: end }).expect(201)).body.id;
    await create({ appointmentId: appt, serviceDate: '2026-07-01' }).expect(201);
    await create({ appointmentId: appt, serviceDate: '2026-07-01' }).expect(409);
    await create({ appointmentId: appt, patientId: patientNoIns }).expect(422); // paciente sem convênio
  });

  it('resumo por convênio na competência: cobrado, pago, glosa e em aberto (cancelada fora)', async () => {
    const mk = async (o: object) => (await create({ serviceDate: '2026-06-15', ...o }).expect(201)).body.id as string;
    const paid = await mk({ amountCents: 10_000 });
    await go(paid, { to: 'SUBMITTED' }).expect(201);
    await go(paid, { to: 'PAID', paidAmountCents: 8_000 }).expect(201);
    const den = await mk({ amountCents: 5_000 });
    await go(den, { to: 'SUBMITTED' }).expect(201);
    await go(den, { to: 'DENIED', denialReason: 'Fora de cobertura' }).expect(201);
    await mk({ amountCents: 3_000 }); // rascunho: em aberto
    const canceled = await mk({ amountCents: 99_000 });
    await go(canceled, { to: 'CANCELED' }).expect(201);
    const r = (await http().get('/billing/summary?competence=2026-06').set(auth(a.ownerToken)).expect(200)).body;
    expect(r.total).toEqual({ claims: 3, billedCents: 18_000, paidCents: 8_000, glosaCents: 7_000, openCents: 3_000 });
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ insuranceName: 'Amil', billedCents: 18_000 });
    // outra clínica não vê nada
    expect((await http().get('/billing/summary?competence=2026-06').set(auth(b.ownerToken)).expect(200)).body.total.claims).toBe(0);
  });

  it('lista com filtros e isola por clínica', async () => {
    const r = (await http().get('/billing/claims?competence=2026-06&status=PAID').set(auth(a.ownerToken)).expect(200)).body;
    expect(r.total).toBe(1);
    expect(r.items[0].status).toBe('PAID');
    expect((await http().get('/billing/claims').set(auth(b.ownerToken)).expect(200)).body.total).toBe(0);
    await http().get('/billing/claims?competence=2026-6').set(auth(a.ownerToken)).expect(400);
  });

  it('exporta CSV da competência: cabeçalho, valores em vírgula, proteção contra fórmula, auditoria e isolamento', async () => {
    const evil = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: '=HYPERLINK("http://x")', insuranceId: ins }).expect(201)).body.id;
    const id = (await create({ patientId: evil, serviceDate: '2026-03-03', description: '+cmd', amountCents: 12_345 }).expect(201)).body.id;
    await go(id, { to: 'SUBMITTED' }).expect(201);
    await go(id, { to: 'PAID', paidAmountCents: 10_000 }).expect(201);
    const r = await http().get('/billing/claims/export?competence=2026-03').set(auth(a.ownerToken)).expect(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.headers['content-disposition']).toContain('guias-2026-03.csv');
    const lines = r.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe('Competência;Convênio;Paciente;Data do atendimento;Descrição;Código TUSS;Autorização;Situação;Valor cobrado;Valor pago;Glosa;Motivo da negativa');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('2026-03;Amil;"\'=HYPERLINK(""http://x"")";2026-03-03;\'+cmd;;;Paga;123,45;100,00;23,45;');
    expect(await prisma.auditLog.count({ where: { clinicId: a.clinicId, action: 'billing.claims_exported' } })).toBe(1);
    expect((await http().get('/billing/claims/export?competence=2026-03').set(auth(b.ownerToken)).expect(200)).text.trim().split('\r\n')).toHaveLength(1);
    await http().get('/billing/claims/export?competence=2026-3').set(auth(a.ownerToken)).expect(400);
    await http().get('/billing/claims/export?competence=2026-03').set(auth(reception)).expect(403);
  });

  it('lote de envio: envia todas as rascunho do convênio/competência, soma, audita e não repete', async () => {
    const mk = async (o: object) => (await create({ serviceDate: '2026-02-10', ...o }).expect(201)).body.id as string;
    const g1 = await mk({ amountCents: 10_000 });
    const g2 = await mk({ amountCents: 5_000 });
    const sentBefore = await mk({ amountCents: 700 });
    await go(sentBefore, { to: 'SUBMITTED' }).expect(201); // já enviada: fica de fora
    await mk({ serviceDate: '2026-01-10', amountCents: 900 }); // outra competência: fica de fora
    const post = (b: object, t = a.ownerToken) => http().post('/billing/batches').set(auth(t)).send(b);

    const batch = (await post({ insuranceId: ins, competence: '2026-02' }).expect(201)).body;
    expect(batch).toMatchObject({ claimsCount: 2, totalCents: 15_000, competence: '2026-02', protocol: null });
    const list = (await http().get('/billing/claims?competence=2026-02').set(auth(a.ownerToken)).expect(200)).body.items;
    for (const id of [g1, g2]) expect(list.find((c: any) => c.id === id)).toMatchObject({ status: 'SUBMITTED', batchId: batch.id });
    expect(list.find((c: any) => c.id === sentBefore).batchId).toBeNull();
    expect((await http().get('/billing/claims?competence=2026-01').set(auth(a.ownerToken))).body.items[0].status).toBe('DRAFT');
    const log = await prisma.auditLog.findFirstOrThrow({ where: { clinicId: a.clinicId, action: 'billing.batch_created', entityId: batch.id } });
    expect(log.metadata).toMatchObject({ claims: 2, totalCents: 15_000 });

    await post({ insuranceId: ins, competence: '2026-02' }).expect(409); // nada mais em rascunho
    const p = (await http().patch(`/billing/batches/${batch.id}`).set(auth(a.ownerToken)).send({ protocol: 'PROT-123' }).expect(200)).body;
    expect(p.protocol).toBe('PROT-123');
    expect((await http().get('/billing/batches?competence=2026-02').set(auth(a.ownerToken)).expect(200)).body).toHaveLength(1);
    expect((await http().get('/billing/batches').set(auth(b.ownerToken)).expect(200)).body).toHaveLength(0);
    await http().patch(`/billing/batches/${batch.id}`).set(auth(b.ownerToken)).send({ protocol: 'X' }).expect(404);
    await post({ insuranceId: ins, competence: '2026-02' }, reception).expect(403);
    await post({ insuranceId: ins, competence: '2026-2' }).expect(400);
    await post({ insuranceId: ins2, competence: '2026-02' }).expect(409);
  });

  it('dois lotes simultâneos não pegam a mesma guia: um vence, o outro recebe 409', async () => {
    for (let i = 0; i < 3; i++) await create({ serviceDate: '2026-02-20', amountCents: 1_000 + i }).expect(201);
    const rs = await Promise.all(Array.from({ length: 4 }, () => http().post('/billing/batches').set(auth(a.ownerToken)).send({ insuranceId: ins, competence: '2026-02' })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(3);
    expect(rs.find((r) => r.status === 201)!.body.claimsCount).toBe(3);
  });

  it('guia de outra clínica: 404 ao editar e ao movimentar', async () => {
    const id = (await create({ serviceDate: '2026-05-05' }).expect(201)).body.id;
    await http().patch(`/billing/claims/${id}`).set(auth(b.ownerToken)).send({ amountCents: 1 }).expect(404);
    await go(id, { to: 'SUBMITTED' }, b.ownerToken).expect(404);
  });

  it('permissões: financeiro lê e escreve; recepção não acessa', async () => {
    await http().get('/billing/claims').set(auth(finance)).expect(200);
    await create({ serviceDate: '2026-04-04' }, finance).expect(201);
    await http().get('/billing/claims').set(auth(reception)).expect(403);
    await create({}, reception).expect(403);
    await http().get('/billing/claims').expect(401);
  });
});
