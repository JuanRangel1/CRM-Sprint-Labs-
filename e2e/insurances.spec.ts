import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('convênios: cadastra, vincula ao paciente, desativa e mantém o histórico', async ({ page }) => {
  await registerClinic(page, 'conv');

  // cadastro do convênio
  await page.goto('/insurances');
  await page.getByLabel('Nome do convênio').fill('Unimed Teste');
  await page.getByLabel(/Código/).fill('123456');
  await page.getByRole('button', { name: 'Adicionar convênio' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Unimed Teste' })).toContainText('Ativo');

  // nome repetido é recusado com mensagem clara
  await page.getByLabel('Nome do convênio').fill('Unimed Teste');
  await page.getByRole('button', { name: 'Adicionar convênio' }).click();
  await expect(page.getByText('Já existe um convênio com este nome')).toBeVisible();

  // paciente com convênio
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Novo paciente' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Paciente Convênio');
  await page.getByLabel('Convênio').selectOption({ label: 'Unimed Teste' });
  await page.getByLabel('Carteirinha').fill('0001-2222');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Paciente Convênio' })).toContainText('Unimed Teste');

  // ficha mostra o convênio e a carteirinha
  await page.getByRole('link', { name: 'Paciente Convênio' }).click();
  await expect(page.getByText('Convênio Unimed Teste')).toBeVisible();
  await expect(page.getByText('0001-2222')).toBeVisible();

  // desativar o convênio não some da ficha; fica marcado como inativo na edição
  await page.goto('/insurances');
  await page.getByRole('button', { name: 'Desativar Unimed Teste' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Unimed Teste' })).toContainText('Inativo');
  await page.goto('/patients');
  await page.getByRole('link', { name: 'Paciente Convênio' }).click();
  await expect(page.getByText('Convênio Unimed Teste')).toBeVisible();
  await expect(page.getByText('0001-2222')).toBeVisible();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await expect(page.getByLabel('Convênio')).toHaveValue(/.+/);
  await expect(page.getByLabel('Convênio').locator('option:checked')).toHaveText('Unimed Teste (inativo)');

  // voltar a particular
  await page.getByLabel('Convênio').selectOption({ label: 'Particular (sem convênio)' });
  await page.getByLabel('Carteirinha').fill('');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText(/Convênio Unimed Teste/)).toHaveCount(0);
});
