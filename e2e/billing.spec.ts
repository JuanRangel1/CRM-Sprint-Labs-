import { expect, Page, test } from '@playwright/test';
import { createPatient, registerClinic } from './helpers';

/** Select do convênio na "Nova guia" (o rótulo "Convênio do lote" também começa com Convênio). */
const claimInsurance = (page: Page) => page.locator('label', { hasText: /^Convênio/ }).filter({ hasNotText: 'do lote' }).locator('select');

test('faturamento: cria guia, envia, registra pagamento parcial e vê a glosa no resumo', async ({ page }) => {
  await registerClinic(page, 'fatura');

  // convênio e paciente vinculado
  await page.goto('/insurances');
  await page.getByLabel('Nome do convênio').fill('Amil Teste');
  await page.getByRole('button', { name: 'Adicionar convênio' }).click();
  await expect(page.getByText('Amil Teste')).toBeVisible();
  await createPatient(page, 'Paciente Convênio');
  await page.getByRole('link', { name: 'Paciente Convênio' }).click();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Convênio').selectOption({ label: 'Amil Teste' });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar cadastro' })).toBeVisible();

  await page.goto('/billing');
  await expect(page.getByText('Nenhuma guia nesta competência.')).toBeVisible();
  await claimInsurance(page).selectOption({ label: 'Amil Teste' });
  await page.locator('label', { hasText: /^Paciente/ }).locator('select').selectOption({ label: 'Paciente Convênio' });
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Data do atendimento').fill(iso);
  await page.getByLabel('Valor (R$)').fill('200,00');
  await page.getByRole('button', { name: 'Criar guia' }).click();

  const row = page.getByRole('listitem', { name: 'Guia de Paciente Convênio' });
  await expect(row.getByText('Rascunho')).toBeVisible();
  await row.getByRole('button', { name: 'Enviar' }).click();
  await expect(row.getByText('Enviada')).toBeVisible();

  page.once('dialog', (d) => d.accept('150,00'));
  await row.getByRole('button', { name: 'Registrar pagamento' }).click();
  await expect(row.getByText('Paga')).toBeVisible();
  await expect(row.getByText(/glosa R\$\s*50,00/)).toBeVisible();

  const summary = page.getByLabel('Resumo da competência');
  await expect(summary).toContainText('Cobrado');
  await expect(summary.getByText(/R\$\s*200,00/)).toBeVisible();
  await expect(summary.getByText(/R\$\s*150,00/)).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Exportar CSV da competência' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^guias-\d{4}-\d{2}\.csv$/);
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('Paciente Convênio');
  expect(csv).toContain(';Paga;200,00;150,00;50,00;');
});

test('faturamento: envia rascunhos como lote e informa o protocolo', async ({ page }) => {
  await registerClinic(page, 'fatura-lote');
  await page.goto('/insurances');
  await page.getByLabel('Nome do convênio').fill('Bradesco Teste');
  await page.getByRole('button', { name: 'Adicionar convênio' }).click();
  await expect(page.getByText('Bradesco Teste')).toBeVisible();
  await createPatient(page, 'Paciente Lote');
  await page.getByRole('link', { name: 'Paciente Lote' }).click();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Convênio').selectOption({ label: 'Bradesco Teste' });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar cadastro' })).toBeVisible();

  await page.goto('/billing');
  await claimInsurance(page).selectOption({ label: 'Bradesco Teste' });
  await page.locator('label', { hasText: /^Paciente/ }).locator('select').selectOption({ label: 'Paciente Lote' });
  const d = new Date();
  await page.getByLabel('Data do atendimento').fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  await page.getByLabel('Valor (R$)').fill('80,00');
  await page.getByRole('button', { name: 'Criar guia' }).click();
  const row = page.getByRole('listitem', { name: 'Guia de Paciente Lote' });
  await expect(row.getByText('Rascunho')).toBeVisible();

  await page.getByLabel('Convênio do lote').selectOption({ label: 'Bradesco Teste' });
  page.once('dialog', (dlg) => dlg.accept());
  await page.getByRole('button', { name: 'Enviar rascunhos como lote' }).click();
  await expect(row.getByText('Enviada')).toBeVisible();
  const batch = page.getByRole('listitem', { name: 'Lote de Bradesco Teste' });
  await expect(batch).toContainText('1 guia');
  await expect(batch).toContainText('Sem protocolo');

  page.once('dialog', (dlg) => dlg.accept('PROT-9'));
  await batch.getByRole('button', { name: 'Informar protocolo' }).click();
  await expect(batch).toContainText('Protocolo PROT-9');
});
