import { expect, test } from '@playwright/test';
import { createPatient, registerClinic } from './helpers';

test('auditoria mostra quem exportou dados; painel de relatórios aparece no dashboard', async ({ page }) => {
  await registerClinic(page, 'audit');
  await createPatient(page, 'Paciente Auditoria');

  // gera um evento auditável: exportação LGPD
  await page.getByRole('link', { name: 'Paciente Auditoria' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar dados do titular' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.json$/);

  await page.getByRole('link', { name: 'Auditoria' }).click();
  await expect(page).toHaveURL(/\/audit/);
  const row = page.getByRole('row', { name: /Exportou dados do titular/ });
  await expect(row).toContainText('Dona Teste');
  await expect(row.getByRole('link', { name: 'Paciente Auditoria' })).toBeVisible();

  // filtro: uma ação que não ocorreu não deve listar nada
  await page.getByLabel('Ação').selectOption({ label: 'Exportou dados do titular' });
  await expect(page.getByRole('row', { name: /Exportou dados do titular/ })).toHaveCount(1);

  // relatórios no painel
  await page.getByRole('link', { name: 'Painel' }).click();
  await page.getByRole('button', { name: /Relatório de atendimentos/ }).click(); // o relatório fica recolhido no painel
  await expect(page.getByRole('heading', { name: 'Relatório de atendimentos' })).toBeVisible();
  const novos = () => page.getByText('Novos pacientes', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-card")][1]');
  await expect(page.getByText('Taxa de faltas')).toBeVisible();
  await expect(page.getByText('Sem consultas no período.')).toBeVisible();
  await expect(novos()).toContainText('1');
  await page.getByLabel('Período do relatório').selectOption('90');
  await expect(novos()).toContainText('1');
});
