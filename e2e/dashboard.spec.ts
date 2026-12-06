import { expect, Page, test } from '@playwright/test';
import { createPatient, createProfessional, registerClinic } from './helpers';

/** Valor do cartão de resumo cujo rótulo é `label`. */
const stat = (page: Page, label: string) => page.getByText(label, { exact: true }).locator('xpath=following-sibling::p[1]');

test('painel: começa vazio e passa a refletir paciente e consulta de hoje', async ({ page }) => {
  await registerClinic(page, 'painel');
  await expect(page.getByRole('heading', { name: /^Olá, / })).toBeVisible();
  await expect(stat(page, 'Consultas hoje')).toHaveText('0');
  await expect(stat(page, 'Próximos 7 dias')).toHaveText('0');
  await expect(stat(page, 'Pacientes ativos')).toHaveText('0');
  await expect(page.getByText('Nenhuma consulta para hoje.')).toBeVisible();
  await expect(page.getByRole('img', { name: /Gráfico de consultas por dia/ })).toBeVisible();

  await createPatient(page, 'Paciente Painel');
  await createProfessional(page, 'Dr. Painel', 'Clínica geral');
  await page.goto('/agenda');
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  await page.locator('label', { hasText: /^Paciente/ }).locator('select').selectOption({ label: 'Paciente Painel' });
  await page.locator('label', { hasText: /^Profissional/ }).locator('select').selectOption({ index: 1 });
  await page.getByLabel('Horário').fill('15:30');
  await page.getByRole('button', { name: 'Agendar' }).click();
  await expect(page.getByText('Paciente Painel').first()).toBeVisible();

  await page.goto('/dashboard');
  await expect(stat(page, 'Consultas hoje')).toHaveText('1');
  await expect(stat(page, 'Próximos 7 dias')).toHaveText('1');
  await expect(stat(page, 'Pacientes ativos')).toHaveText('1');
  await expect(page.getByText('Nenhuma consulta para hoje.')).toBeHidden();
  await expect(page.getByText('Paciente Painel')).toBeVisible();
  await expect(page.getByText(/15:30 · Dr\. Painel/)).toBeVisible();
});

test('painel: consulta cancelada não conta nos resumos', async ({ page }) => {
  await registerClinic(page, 'painel-cancel');
  await createPatient(page, 'Paciente Cancelada');
  await createProfessional(page, 'Dra. Cancelada', 'Clínica geral');
  await page.goto('/agenda');
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  await page.locator('label', { hasText: /^Paciente/ }).locator('select').selectOption({ label: 'Paciente Cancelada' });
  await page.locator('label', { hasText: /^Profissional/ }).locator('select').selectOption({ index: 1 });
  await page.getByLabel('Horário').fill('16:00');
  await page.getByRole('button', { name: 'Agendar' }).click();
  const status = page.getByLabel('Status de Paciente Cancelada');
  await expect(status).toHaveValue('SCHEDULED');
  await status.selectOption('CANCELED');
  await expect(status).toHaveValue('CANCELED');

  await page.goto('/dashboard');
  await expect(stat(page, 'Pacientes ativos')).toHaveText('1'); // já carregou
  await expect(stat(page, 'Consultas hoje')).toHaveText('0');
  await expect(stat(page, 'Próximos 7 dias')).toHaveText('0');
  await expect(page.getByText('Nenhuma consulta para hoje.')).toBeVisible();
});
