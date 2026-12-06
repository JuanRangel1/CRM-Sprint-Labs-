import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

test('consentimento para SMS/WhatsApp: exige celular válido, concede no cadastro e revoga na edição', async ({ page }) => {
  await registerClinic(page, 'aceite');
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Novo paciente' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Paciente Aceite');
  await page.getByLabel('Telefone').fill('(11) 3333-4444'); // fixo: não recebe SMS
  await page.getByRole('checkbox', { name: /Autorizo receber lembretes/ }).check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText(/informe um celular válido/)).toBeVisible();

  await page.getByLabel('Telefone').fill('(11) 99999-8888');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('link', { name: 'Paciente Aceite' }).click();

  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  const box = page.getByRole('checkbox', { name: /Autorizo receber lembretes/ });
  await expect(box).toBeChecked(); // o cadastro já gravou o aceite

  await box.uncheck();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar cadastro' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await expect(page.getByRole('checkbox', { name: /Autorizo receber lembretes/ })).not.toBeChecked();
});
