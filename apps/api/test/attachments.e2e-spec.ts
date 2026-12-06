import { INestApplication } from '@nestjs/common';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createStaffAndLogin, registerClinic, resetDb, Tenant } from './helpers';

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('conteúdo sigiloso do laudo '.repeat(20))]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);

describe('Anexos do prontuário (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Tenant;
  let b: Tenant;
  let doctorA: string;
  let doctorB: string;
  let patientA: string;
  let patientB: string;
  let storageDir: string;
  const http = () => request(app.getHttpServer());

  const upload = (token: string, patientId: string, content: Buffer, filename = 'laudo.pdf', fields: Record<string, string> = {}) => {
    let r = http().post(`/patients/${patientId}/attachments`).set(auth(token));
    for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
    return r.attach('file', content, { filename });
  };
  const files = () => readdirSync(storageDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'crm-e2e-storage-'));
    process.env.STORAGE_DIR = storageDir;
    ({ app, prisma } = await createApp());
    await resetDb(prisma);
    a = await registerClinic(app, 'AN');
    b = await registerClinic(app, 'BN');
    doctorA = await createStaffAndLogin(app, prisma, a.clinicId, 'PROFESSIONAL');
    doctorB = await createStaffAndLogin(app, prisma, b.clinicId, 'PROFESSIONAL');
    patientA = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Paciente Anexo A' }).expect(201)).body.id;
    patientB = (await http().post('/patients').set(auth(b.ownerToken)).send({ name: 'Paciente Anexo B' }).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
    rmSync(storageDir, { recursive: true, force: true });
    delete process.env.STORAGE_DIR;
  });

  it('profissional envia PDF; lista e baixa o mesmo conteúdo, com cabeçalhos seguros', async () => {
    const up = await upload(doctorA, patientA, PDF, 'Laudo Final.pdf', { description: 'Hemograma' }).expect(201);
    expect(up.body).toMatchObject({ fileName: 'Laudo Final.pdf', mimeType: 'application/pdf', sizeBytes: PDF.length, description: 'Hemograma' });
    expect(up.body.storageKey).toBeUndefined(); // caminho interno nunca é exposto
    expect(up.body.sha256).toBeUndefined();

    const list = await http().get(`/patients/${patientA}/attachments`).set(auth(doctorA)).expect(200);
    expect(list.body.map((i: { id: string }) => i.id)).toEqual([up.body.id]);

    const dl = await http().get(`/patients/${patientA}/attachments/${up.body.id}/download`).set(auth(doctorA)).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(Buffer.compare(dl.body, PDF)).toBe(0);
    expect(dl.headers['content-type']).toContain('application/pdf');
    expect(dl.headers['content-disposition']).toMatch(/^attachment;/);
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect(dl.headers['cache-control']).toContain('no-store');
  });

  it('o tipo vem dos bytes: HTML/script renomeado para .pdf é recusado (415) e nada é gravado', async () => {
    const before = files();
    await upload(doctorA, patientA, Buffer.from('<html><script>alert(1)</script></html>'), 'laudo.pdf').expect(415);
    await upload(doctorA, patientA, Buffer.from('#!/bin/sh\nrm -rf /'), 'foto.png').expect(415);
    expect(files()).toBe(before);
  });

  it('aceita PNG; extensão errada é corrigida pelo conteúdo', async () => {
    const r = await upload(doctorA, patientA, PNG, 'raio-x.pdf').expect(201);
    expect(r.body).toMatchObject({ fileName: 'raio-x.png', mimeType: 'image/png' });
  });

  it('valida tamanho, arquivo ausente, vazio e campos extras', async () => {
    await upload(doctorA, patientA, Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(10 * 1024 * 1024)]), 'grande.pdf').expect(413);
    await http().post(`/patients/${patientA}/attachments`).set(auth(doctorA)).expect(400);
    await upload(doctorA, patientA, Buffer.alloc(0)).expect(400);
    await upload(doctorA, patientA, PDF, 'a.pdf', { clinicId: b.clinicId }).expect(400);
    await upload(doctorA, patientA, PDF, 'a.pdf', { recordEntryId: 'nao-e-uuid' }).expect(400);
  });

  it('vincula a um registro do prontuário do MESMO paciente; de outro paciente é 404 e não deixa arquivo órfão', async () => {
    const entry = (await http().post(`/patients/${patientA}/records`).set(auth(doctorA)).send({ title: 'Consulta', content: 'Pedido de exame' }).expect(201)).body.id;
    const ok = await upload(doctorA, patientA, PDF, 'ok.pdf', { recordEntryId: entry }).expect(201);
    expect(ok.body.recordEntryId).toBe(entry);

    const other = (await http().post('/patients').set(auth(a.ownerToken)).send({ name: 'Outro Paciente A' }).expect(201)).body.id;
    const before = files();
    await upload(doctorA, other, PDF, 'x.pdf', { recordEntryId: entry }).expect(404);
    expect(files()).toBe(before); // o arquivo gravado antes da falha foi removido
  });

  describe('isolamento entre clínicas', () => {
    it('B não lista, baixa nem envia para paciente de A (404)', async () => {
      const up = await upload(doctorA, patientA, PDF, 'privado.pdf').expect(201);
      await http().get(`/patients/${patientA}/attachments`).set(auth(doctorB)).expect(404);
      await http().get(`/patients/${patientA}/attachments/${up.body.id}/download`).set(auth(doctorB)).expect(404);
      await upload(doctorB, patientA, PDF).expect(404);
      // id de A com paciente de B também não casa
      await http().get(`/patients/${patientB}/attachments/${up.body.id}/download`).set(auth(doctorB)).expect(404);
    });
  });

  describe('permissões e imutabilidade', () => {
    it('recepção e dono, sem autorização de prontuário, recebem 403; sem token, 401', async () => {
      const rec = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST');
      await http().get(`/patients/${patientA}/attachments`).set(auth(rec)).expect(403);
      await upload(rec, patientA, PDF).expect(403);
      await http().get(`/patients/${patientA}/attachments`).set(auth(a.ownerToken)).expect(403);
      await http().get(`/patients/${patientA}/attachments`).expect(401);
    });

    it('com medical_records:read extra, a recepção lê, mas continua sem poder enviar', async () => {
      const rec = await createStaffAndLogin(app, prisma, a.clinicId, 'RECEPTIONIST', ['medical_records:read']);
      await http().get(`/patients/${patientA}/attachments`).set(auth(rec)).expect(200);
      await upload(rec, patientA, PDF).expect(403);
    });

    it('não existe editar nem apagar anexo', async () => {
      const id = (await upload(doctorA, patientA, PDF, 'imutavel.pdf').expect(201)).body.id;
      await http().delete(`/patients/${patientA}/attachments/${id}`).set(auth(doctorA)).expect(404);
      await http().patch(`/patients/${patientA}/attachments/${id}`).set(auth(doctorA)).send({ fileName: 'x' }).expect(404);
    });
  });

  it('todo acesso é auditado, sem nome de arquivo nem conteúdo no log', async () => {
    const id = (await upload(doctorA, patientA, PDF, 'Exame do Fulano.pdf').expect(201)).body.id;
    await http().get(`/patients/${patientA}/attachments`).set(auth(doctorA)).expect(200);
    await http().get(`/patients/${patientA}/attachments/${id}/download`).set(auth(doctorA)).expect(200);
    const logs = await http().get(`/audit?entityId=${patientA}&pageSize=100`).set(auth(a.ownerToken)).expect(200);
    const actions = logs.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['medical_record.attachment_upload', 'medical_record.attachment_list', 'medical_record.attachment_read']));
    const dump = JSON.stringify(logs.body);
    expect(dump).not.toContain('Fulano');
    expect(dump).not.toContain('sigiloso');
  });

  it('arquivo adulterado no armazenamento é detectado (sha256) e não é entregue', async () => {
    const id = (await upload(doctorA, patientA, PDF, 'integro.pdf').expect(201)).body.id;
    const row = await prisma.tenantTx(a.clinicId, (tx) => tx.recordAttachment.findUniqueOrThrow({ where: { id } }));
    const { writeFileSync } = await import('node:fs');
    writeFileSync(path.join(storageDir, row.storageKey), Buffer.concat([Buffer.from('%PDF-'), Buffer.from('adulterado')]));
    await http().get(`/patients/${patientA}/attachments/${id}/download`).set(auth(doctorA)).expect(500);
  });
});
