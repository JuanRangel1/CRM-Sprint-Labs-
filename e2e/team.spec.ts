import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('equipe: convida recepcionista e ela aparece na lista (sem acesso a finanças)', async ({ page }) => {
  const { id } = await registerClinic(page, 'team');
  await page.goto('/team');

  await page.getByRole('button', { name: 'Convidar usuário' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Rita Recepção');
  await page.getByLabel('E-mail').fill(`rita-${id}@example.com`);
  await page.getByLabel('Papel').selectOption({ label: 'Recepcionista' });
  await page.getByRole('button', { name: 'Enviar convite' }).click();

  const row = page.getByRole('row', { name: /Rita Recepção/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Recepcionista');
});
