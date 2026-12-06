import { expect, test } from '@playwright/test';
import { login, mailLink, PASSWORD, registerClinic } from './helpers';

const NEW_PASSWORD = 'NovaSenha5678';

test('recuperação de senha: pede o link, define nova senha, o link não vale duas vezes e a senha antiga deixa de funcionar', async ({ page, browser }) => {
  const { ownerEmail } = await registerClinic(page, 'recupera');
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto('/forgot-password');
  await page.getByLabel('E-mail').fill(ownerEmail);
  await page.getByRole('button', { name: 'Enviar instruções' }).click();
  await expect(page.getByRole('heading', { name: 'Verifique seu e-mail' })).toBeVisible();

  const link = await mailLink('password-reset', ownerEmail);
  expect(link).toMatch(/\/reset-password\?token=/);

  // a senha só muda no segundo passo; a mesma resposta vale para e-mail inexistente (sem enumeração)
  await page.goto('/forgot-password');
  await page.getByLabel('E-mail').fill(`ninguem-${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Enviar instruções' }).click();
  await expect(page.getByRole('heading', { name: 'Verifique seu e-mail' })).toBeVisible();

  // nova senha: confirmação divergente é recusada no formulário
  await page.goto(link);
  await page.getByLabel('Nova senha').fill(NEW_PASSWORD);
  await page.getByLabel('Confirmar senha').fill('Diferente9999');
  await page.getByRole('button', { name: 'Redefinir senha' }).click();
  await expect(page).toHaveURL(/reset-password/);

  await page.getByLabel('Confirmar senha').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Redefinir senha' }).click();
  await expect(page).toHaveURL(/\/login/);

  // a senha antiga não entra mais; a nova entra
  await login(page, ownerEmail, PASSWORD);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('form [role="alert"]')).toBeVisible();
  await login(page, ownerEmail, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard/);

  // o link é de uso único
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto(link);
  await p2.getByLabel('Nova senha').fill('OutraSenha4321');
  await p2.getByLabel('Confirmar senha').fill('OutraSenha4321');
  await p2.getByRole('button', { name: 'Redefinir senha' }).click();
  await expect(p2.locator('form [role="alert"]')).toBeVisible();
  await expect(p2).toHaveURL(/reset-password/);
  await other.close();
});
