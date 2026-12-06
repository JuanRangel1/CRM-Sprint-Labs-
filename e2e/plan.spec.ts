import { expect, test } from '@playwright/test';
import { createProfessional, registerClinic } from './helpers';

test('plano: mostra uso versus limites e bloqueia cadastro ao atingir o limite', async ({ page }) => {
  await registerClinic(page, 'plano');

  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'Plano' })).toBeVisible();
  await expect(page.getByText('Período de teste').first()).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Profissionais' })).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByText('1 de 5')).toBeVisible(); // só o proprietário

  // o teste permite 3 profissionais
  await createProfessional(page, 'Dra. Um', 'Clínica geral');
  await createProfessional(page, 'Dr. Dois', 'Pediatria');
  await createProfessional(page, 'Dra. Três', 'Dermatologia');

  await page.goto('/professionals');
  await page.getByRole('button', { name: 'Novo profissional' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Dr. Quatro');
  await page.getByLabel('Especialidade', { exact: true }).fill('Cardiologia');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText(/Limite do plano atingido para profissionais/)).toBeVisible();
  await expect(page.getByText('Dr. Quatro')).toHaveCount(0);

  // a tela de plano reflete o uso
  await page.goto('/plan');
  await expect(page.getByRole('progressbar', { name: 'Profissionais' })).toHaveAttribute('aria-valuenow', '100');
  await expect(page.getByText('3 de 3')).toBeVisible();
});
