import { expect, test } from '@playwright/test';
import { createPatient, createProfessional, registerClinic } from './helpers';

test('agenda: agenda consulta, muda o status e bloqueia conflito de horário', async ({ page }) => {
  await registerClinic(page, 'agenda');
  await createPatient(page, 'Paciente Agenda');
  await createProfessional(page, 'Dra. Agenda', 'Dermatologia');

  await page.goto('/agenda');
  const book = async () => {
    await page.getByRole('button', { name: 'Novo agendamento' }).click();
    await page.locator('label', { hasText: /^Paciente/ }).locator('select').selectOption({ label: 'Paciente Agenda' });
    await page.locator('label', { hasText: /^Profissional/ }).locator('select').selectOption({ index: 1 });
    await page.getByLabel('Horário').fill('14:00');
    await page.getByRole('button', { name: 'Agendar' }).click();
  };

  await book();
  await expect(page.getByText('Paciente Agenda').first()).toBeVisible();

  const status = page.getByLabel('Status de Paciente Agenda');
  await expect(status).toHaveValue('SCHEDULED');
  await status.selectOption('CONFIRMED');
  await expect(status).toHaveValue('CONFIRMED');
  await page.reload();
  await expect(page.getByLabel('Status de Paciente Agenda')).toHaveValue('CONFIRMED');

  // mesmo profissional e horário: a API recusa e a tela mostra o motivo
  await book();
  await expect(page.getByText('O profissional já possui agendamento neste horário')).toBeVisible();
});
