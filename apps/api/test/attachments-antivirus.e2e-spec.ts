import { INestApplication } from '@nestjs/common';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { startFakeClamd } from './support/fake-clamd';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

const pdf = (extra: string) => Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(extra)]);

describe('Anexos com antivírus (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let doctor: string;
  let patient: string;
  let storageDir: string;
  let clamd: Awaited<ReturnType<typeof startFakeClamd>>;
  const http = () => request(app.getHttpServer());
  const upload = (content: Buffer) => http().post(`/patients/${patient}/attachments`).set(auth(doctor)).attach('file', content, { filename: 'laudo.pdf' });
  const files = () => readdirSync(storageDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'crm-e2e-av-'));
    process.env.STORAGE_DIR = storageDir;
    clamd = await startFakeClamd();
    process.env.CLAMD_HOST = '127.0.0.1';
    process.env.CLAMD_PORT = String(clamd.port);
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'AV');
    doctor = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');
    patient = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente AV' }).expect(201)).body.id;
  });
  afterAll(async () => {
    delete process.env.CLAMD_HOST;
    delete process.env.CLAMD_PORT;
    delete process.env.CLAMD_FAIL_OPEN;
    await app.close();
    await clamd.close().catch(() => undefined);
    rmSync(storageDir, { recursive: true, force: true });
  });

  it('arquivo limpo passa e o antivírus recebeu exatamente o conteúdo', async () => {
    const content = pdf('laudo normal');
    await upload(content).expect(201);
    expect(clamd.received.at(-1)!.equals(content)).toBe(true);
    expect(files()).toBe(1);
  });

  it('arquivo infectado: 422, nada gravado no disco nem no banco, e a recusa é auditada sem nome de arquivo', async () => {
    const before = await prisma.recordAttachment.count();
    const r = await upload(pdf('EICAR-TEST')).expect(422);
    expect(r.body.message).toMatch(/antivírus/);
    expect(files()).toBe(1);
    expect(await prisma.recordAttachment.count()).toBe(before);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { clinicId: a.clinicId, action: 'medical_record.attachment_rejected_malware' } });
    expect(log.metadata).toMatchObject({ signature: 'Eicar-Test-Signature' });
    expect(JSON.stringify(log.metadata)).not.toContain('laudo.pdf');
  });

  it('antivírus fora do ar: falha fechado (503) e nada é gravado', async () => {
    await clamd.close();
    await upload(pdf('qualquer')).expect(503);
    expect(files()).toBe(1);
  });

  it('com CLAMD_FAIL_OPEN=true (escolha explícita) o envio passa mesmo sem antivírus', async () => {
    process.env.CLAMD_FAIL_OPEN = 'true';
    await upload(pdf('outro laudo')).expect(201);
    expect(files()).toBe(2);
  });
});
