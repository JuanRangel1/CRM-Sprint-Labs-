import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('financeiro: lança receita, marca como recebida e estorna', async ({ page }) => {
  await registerClinic(page, 'fin');
  await page.goto('/finance');

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  await page.getByLabel('Descrição').fill('Consulta particular');
  await page.getByLabel('Categoria').fill('Consultas');
  await page.getByLabel('Valor (R$)').fill('150,00');
  await page.getByLabel('Vencimento').fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  const row = page.getByRole('row', { name: /Consulta particular/ });
  await expect(row).toContainText('R$');
  await expect(row).toContainText('150,00');

  await row.getByRole('button', { name: 'Marcar recebido' }).click();
  await expect(row.getByRole('button', { name: 'Marcar recebido' })).toHaveCount(0);
  await expect(page.getByText('Saldo realizado').locator('..')).toContainText('150,00');

  // estorno = cancelar (nada é apagado); pede confirmação num diálogo
  await row.getByRole('button', { name: 'Estornar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Estornar' }).click();
  await expect(row.getByRole('button', { name: 'Estornar' })).toHaveCount(0);
  await expect(page.getByText('Saldo realizado').locator('..')).not.toContainText('150,00');
});
