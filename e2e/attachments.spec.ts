import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPatient, registerClinic } from './helpers';

const req = createRequire(path.join(__dirname, '../apps/api/package.json'));
const { PrismaClient } = req('@prisma/client');
const { PrismaPg } = req('@prisma/adapter-pg');
const dbUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL!;

/** O dono não tem prontuário por padrão (regra do briefing): concedemos por autorização explícita. */
async function grantRecords(email: string) {
  const u = new URL(dbUrl);
  const schema = u.searchParams.get('schema') ?? 'public';
  u.searchParams.delete('schema');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: u.toString() }, { schema }) });
  try {
    await prisma.user.update({ where: { email }, data: { extraPermissions: ['medical_records:read', 'medical_records:write'] } });
  } finally {
    await prisma.$disconnect();
  }
}

// PDF mínimo, mas com bytes não-UTF8 no meio para provar que o download não corrompe binários.
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x9f, 0xd0, 0xcf, 0x11]), Buffer.from('\n%%EOF\n')]);

test('anexos do prontuário: envia PDF, baixa idêntico, recusa arquivo disfarçado', async ({ page }) => {
  const { ownerEmail } = await registerClinic(page, 'anexo');
  await createPatient(page, 'Paciente Anexos');
  await page.getByRole('link', { name: 'Paciente Anexos' }).click();

  // sem autorização de prontuário, o painel nem aparece
  await expect(page.getByText('Anexos (exames e documentos)')).toHaveCount(0);

  await grantRecords(ownerEmail);
  await page.reload();
  await expect(page.getByText('Anexos (exames e documentos)')).toBeVisible();

  // envio
  await page.getByLabel(/^Arquivo/).setInputFiles({ name: 'Hemograma Completo.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByLabel('Descrição (opcional)').fill('Exame de rotina');
  await page.getByRole('button', { name: 'Anexar' }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'Hemograma Completo.pdf' });
  await expect(item).toContainText('Exame de rotina');

  // download: bytes idênticos aos enviados
  const [download] = await Promise.all([page.waitForEvent('download'), item.getByRole('link', { name: /Baixar/ }).click()]);
  expect(download.suggestedFilename()).toBe('Hemograma Completo.pdf');
  const saved = await readFile(await download.path());
  expect(Buffer.compare(saved, PDF)).toBe(0);

  // HTML disfarçado de PDF é recusado pelo servidor, com a mensagem na tela
  await page.getByLabel(/^Arquivo/).setInputFiles({ name: 'laudo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<script>alert(1)</script>') });
  await page.getByRole('button', { name: 'Anexar' }).click();
  await expect(page.getByText('Formato não aceito')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'laudo.pdf' })).toHaveCount(0);

  // acessos aparecem na auditoria (dono também precisa de audit:read, que já tem)
  await page.goto('/audit');
  await expect(page.getByRole('row', { name: /Anexou um arquivo ao prontuário/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Baixou um anexo do prontuário/ })).toBeVisible();
});
