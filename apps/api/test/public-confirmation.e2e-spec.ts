import { hashConfirmationToken, newConfirmationToken } from '@crmclinicas/types';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, registerClinic, resetDb, Tenant } from './helpers';

describe('Confirmação de consulta pelo paciente, link público (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let patientId: string;
  let professionalId: string;
  const http = () => request(app.getHttpServer());
  let slot = 0;

  /** Cria uma consulta e já "envia" o lembrete: grava o hash do token, como o worker faz. */
  async function appointmentWithToken(startsAt: Date) {
    slot += 1;
    const row = await prisma.tenantTx(a.clinicId, (tx) =>
      tx.appointment.create({ data: { clinicId: a.clinicId, patientId, professionalId, startsAt, endsAt: new Date(startsAt.getTime() + 1_800_000) } }),
    );
    const token = newConfirmationToken(a.clinicId);
    await prisma.tenantTx(a.clinicId, (tx) =>
      tx.appointment.updateMany({ where: { id: row.id, clinicId: a.clinicId }, data: { confirmationTokenHash: hashConfirmationToken(token), reminderSentAt: new Date() } }),
    );
    return { id: row.id, token };
  }
  const future = (days: number) => new Date(Date.now() + days * 86_400_000 + slot * 3_600_000);
  const statusOf = (id: string) => prisma.tenantTx(a.clinicId, (tx) => tx.appointment.findUniqueOrThrow({ where: { id } })).then((r) => r.status);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'CA');
    b = await registerClinic(app, 'CB');
    patientId = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Maria Souza', email: 'maria@example.com', phone: '11988887777', document: '99988877700' }).expect(201)).body.id;
    professionalId = (await http().post('/professionals').set(auth(a.ownerToken)).send({ name: 'Dra. Ana', specialty: 'Clínica' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET mostra o essencial, sem login, e não vaza dados pessoais nem altera nada', async () => {
    const { id, token } = await appointmentWithToken(future(2));
    const res = await http().get(`/public/appointments/${token}`).expect(200);
    expect(res.body).toMatchObject({ patientFirstName: 'Maria', professionalName: 'Dra. Ana', status: 'SCHEDULED', canConfirm: true, canCancel: true });
    const dump = JSON.stringify(res.body);
    for (const secret of ['maria@example.com', '11988887777', '99988877700', 'Souza']) expect(dump).not.toContain(secret);
    expect(await statusOf(id)).toBe('SCHEDULED'); // abrir o link (ou um antivírus) nunca confirma
  });

  it('POST confirm confirma, é idempotente e deixa rastro na auditoria', async () => {
    const { id, token } = await appointmentWithToken(future(2));
    const r1 = await http().post(`/public/appointments/${token}/confirm`).expect(200);
    expect(r1.body.status).toBe('CONFIRMED');
    await http().post(`/public/appointments/${token}/confirm`).expect(200);
    expect(await statusOf(id)).toBe('CONFIRMED');
    const logs = await http().get(`/audit?entityId=${id}`).set(auth(a.ownerToken)).expect(200);
    const confirmed = logs.body.items.filter((i: { action: string }) => i.action === 'appointment.confirmed_by_patient');
    expect(confirmed).toHaveLength(1); // a repetição não duplica o evento
    expect(confirmed[0].userId).toBeNull();
  });

  it('cancelar libera o horário e bloqueia nova confirmação por esse link', async () => {
    const { id, token } = await appointmentWithToken(future(3));
    await http().post(`/public/appointments/${token}/cancel`).expect(200);
    expect(await statusOf(id)).toBe('CANCELED');
    await http().post(`/public/appointments/${token}/confirm`).expect(410);
    const view = await http().get(`/public/appointments/${token}`).expect(200);
    expect(view.body).toMatchObject({ status: 'CANCELED', canConfirm: false, canCancel: false });
  });

  it('consulta já iniciada/concluída pela clínica não muda mais pelo link', async () => {
    const { id, token } = await appointmentWithToken(future(2));
    await prisma.tenantTx(a.clinicId, (tx) => tx.appointment.updateMany({ where: { id, clinicId: a.clinicId }, data: { status: 'COMPLETED' } }));
    await http().post(`/public/appointments/${token}/cancel`).expect(410);
    expect(await statusOf(id)).toBe('COMPLETED');
  });

  it('link de consulta que já passou expira (410), sem alterar', async () => {
    const { id, token } = await appointmentWithToken(new Date(Date.now() - 3_600_000));
    await http().post(`/public/appointments/${token}/confirm`).expect(410);
    expect(await statusOf(id)).toBe('SCHEDULED');
  });

  it('token inválido, desconhecido, adulterado ou de outra clínica: sempre 404', async () => {
    const { token } = await appointmentWithToken(future(2));
    const random = token.split('.')[1];
    const cases = [
      'lixo',
      `${a.clinicId}.curto`,
      newConfirmationToken(a.clinicId), // formato certo, mas nunca emitido
      `${b.clinicId}.${random}`, // segredo de A com a clínica de B
      `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`, // 1 caractere alterado
    ];
    for (const t of cases) {
      await http().get(`/public/appointments/${t}`).expect(404);
      await http().post(`/public/appointments/${t}/confirm`).expect(404);
      await http().post(`/public/appointments/${t}/cancel`).expect(404);
    }
  });

  it('a API autenticada de B não enxerga o evento do paciente de A', async () => {
    const logs = await http().get('/audit?pageSize=100').set(auth(b.ownerToken)).expect(200);
    expect(JSON.stringify(logs.body)).not.toContain('confirmed_by_patient');
  });
});
