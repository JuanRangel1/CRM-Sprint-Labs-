import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('estoque: cadastra item, entrada, saída acima do saldo recusada, alerta de baixo e histórico', async ({ page }) => {
  await registerClinic(page, 'estoque');
  await page.goto('/stock');

  await page.getByLabel('Nome do item').fill('Luva de procedimento');
  await page.getByLabel('Unidade').fill('cx');
  await page.getByLabel('Estoque mínimo').fill('5');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Luva de procedimento' });
  await expect(row.getByLabel('Saldo de Luva de procedimento')).toHaveText('0 cx');

  // entrada de 4 (abaixo do mínimo 5 → alerta)
  await page.getByRole('button', { name: 'Movimentar Luva de procedimento' }).click();
  await page.getByLabel('Quantidade').fill('4');
  await page.getByLabel('Motivo (opcional)').fill('Compra NF 10');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(row.getByLabel('Saldo de Luva de procedimento')).toHaveText('4 cx');
  await expect(row.getByText('Baixo', { exact: true })).toBeVisible();

  // saída maior que o saldo é recusada com mensagem clara
  await page.getByLabel('Tipo').selectOption('OUT');
  await page.getByLabel('Quantidade').fill('9');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText(/Saldo insuficiente: há 4/)).toBeVisible();
  await expect(row.getByLabel('Saldo de Luva de procedimento')).toHaveText('4 cx');

  // entrada que tira do alerta
  await page.getByLabel('Tipo').selectOption('IN');
  await page.getByLabel('Quantidade').fill('10');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(row.getByLabel('Saldo de Luva de procedimento')).toHaveText('14 cx');
  await expect(row.getByText('Baixo', { exact: true })).toHaveCount(0);

  // histórico
  await page.getByRole('button', { name: 'Histórico de Luva de procedimento' }).click();
  await expect(page.getByText(/Entrada \+10/)).toBeVisible();
  await expect(page.getByText(/Entrada \+4 · Compra NF 10/)).toBeVisible();
});
