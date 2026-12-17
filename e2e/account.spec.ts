import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('minha conta: desliga e religa o aviso de validade do estoque, e a escolha persiste', async ({ page }) => {
  await registerClinic(page, 'conta');
  await page.getByRole('link', { name: 'Minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible();

  const box = page.getByRole('checkbox', { name: /Validade do estoque/ });
  await expect(box).toBeChecked(); // padrão: recebe

  await box.uncheck();
  await expect(page.getByText('Preferência salva.')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Validade do estoque/ })).not.toBeChecked();

  await page.getByRole('checkbox', { name: /Validade do estoque/ }).check();
  await expect(page.getByText('Preferência salva.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Validade do estoque/ })).toBeChecked();
});

test('configurações da clínica: o proprietário desliga o aviso de validade para todos e a escolha persiste', async ({ page }) => {
  await registerClinic(page, 'clinica-aviso');
  await page.getByRole('link', { name: 'Minha conta' }).click();

  const box = page.getByRole('checkbox', { name: /Aviso diário de validade do estoque/ });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByText('Configuração salva.')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Aviso diário de validade do estoque/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /Aviso diário de validade do estoque/ }).check();
  await expect(page.getByText('Configuração salva.')).toBeVisible();
});
