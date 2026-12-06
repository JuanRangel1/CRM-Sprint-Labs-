import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { twilioSignature } from '../src/messaging-webhook/twilio';
import { auth, createApp, registerClinic, resetDb, Tenant } from './helpers';

describe('Opt-out por mensagem recebida (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  const URL = 'https://api.test/public/messaging/inbound';
  const TOKEN = 'twilio-test-token';
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'OA');
    b = await registerClinic(app, 'OB');
  });
  afterAll(async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_WEBHOOK_URL;
    await app.close();
  });
  beforeEach(() => {
    process.env.TWILIO_AUTH_TOKEN = TOKEN;
    process.env.TWILIO_WEBHOOK_URL = URL;
  });

  const patient = async (t: Tenant, name: string, phone: string) =>
    (await http().post('/patients').set(auth(t.ownerToken)).send({ name, phone, messagingConsent: true }).expect(201)).body.id as string;
  const consent = async (t: Tenant, id: string) => (await http().get(`/patients/${id}`).set(auth(t.ownerToken)).expect(200)).body.messagingConsent as boolean;
  const send = (params: Record<string, string>, sig?: string) =>
    http().post('/public/messaging/inbound').set('X-Twilio-Signature', sig ?? twilioSignature(TOKEN, URL, params)).type('form').send(params);

  it('sem configuração o endpoint não existe (404)', async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    await send({ Body: 'SAIR', From: '+5511999998888' }).expect(404);
  });

  it('assinatura inválida: 401 e nada muda', async () => {
    const id = await patient(a, 'Ana', '(11) 91111-2222');
    await send({ Body: 'SAIR', From: '+5511911112222' }, 'assinatura-falsa').expect(401);
    expect(await consent(a, id)).toBe(true);
  });

  it('SAIR revoga o consentimento em todas as clínicas com aquele celular, audita, e preserva os outros', async () => {
    const ana = await patient(a, 'Ana A', '(11) 98888-0001');
    const anaB = await patient(b, 'Ana B', '11988880001');
    const outro = await patient(a, 'Outro', '(11) 98888-0002');
    const res = await send({ Body: ' Sair. ', From: 'whatsapp:+5511988880001' }).expect(200);
    expect(res.headers['content-type']).toMatch(/xml/);
    expect(res.text).toContain('não receberá mais');
    expect(await consent(a, ana)).toBe(false);
    expect(await consent(b, anaB)).toBe(false);
    expect(await consent(a, outro)).toBe(true);
    for (const [clinicId, id] of [[a.clinicId, ana], [b.clinicId, anaB]]) {
      const log = await prisma.auditLog.findMany({ where: { clinicId, entityId: id, action: 'patient.messaging_consent_changed' }, orderBy: { createdAt: 'desc' } });
      expect(log[0].metadata).toMatchObject({ granted: false, via: 'inbound_opt_out' });
    }
  });

  it('mensagem comum não revoga e responde vazio', async () => {
    const id = await patient(a, 'Carla', '(11) 97777-0003');
    const res = await send({ Body: 'sair do plano de saúde', From: '+5511977770003' }).expect(200);
    expect(res.text).toBe('<Response/>');
    expect(await consent(a, id)).toBe(true);
  });

  it('número fixo ou estrangeiro é ignorado', async () => {
    const res = await send({ Body: 'SAIR', From: '+12349013030' }).expect(200);
    expect(res.text).toBe('<Response/>');
  });
});
