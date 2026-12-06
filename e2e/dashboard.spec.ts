import { expect, Page, test } from '@playwright/test';
import { book, createPatient, createProfessional, registerClinic } from './helpers';

const GREETING = /^(Bom dia|Boa tarde|Boa noite), /;

/** Valor do cartão de indicador cujo rótulo é `label`. */
const stat = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator('xpath=ancestor::a[1]').locator('.tnum').first();
const hero = (page: Page) => page.getByRole('region', { name: 'Resumo de hoje' });

test('painel: começa vazio e passa a refletir paciente e consulta de hoje', async ({ page }) => {
  await registerClinic(page, 'painel');
  await expect(page.getByRole('heading', { name: GREETING })).toBeVisible();
  await expect(stat(page, 'Pacientes ativos')).toHaveText('0');
  await expect(hero(page)).toContainText('0');
  await expect(page.getByText('Tudo em dia')).toBeVisible();
  await expect(page.getByText('Nenhuma consulta agendada para hoje nem para amanhã.')).toBeVisible();

  await createPatient(page, 'Paciente Painel');
  await createProfessional(page, 'Dr. Painel', 'Clínica geral');
  await page.goto('/agenda');
  // 23:00 mantém a consulta "ainda por vir" em qualquer hora em que a suíte rode
  await book(page, 'Paciente Painel', '23:00');
  await expect(page.getByRole('button', { name: /Paciente Painel.*agendada/ })).toBeVisible();

  await page.goto('/dashboard');
  await expect(stat(page, 'Pacientes ativos')).toHaveText('1');
  await expect(hero(page)).toContainText('1');
  await expect(hero(page)).toContainText('agendada');
  await expect(page.getByRole('heading', { name: 'Próximos atendimentos' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Paciente Painel' })).toContainText('23:00');
  await expect(page.getByText(/consulta de hoje sem confirmação/)).toBeVisible();
  await expect(page.getByText('Tudo em dia')).toBeHidden();
});

test('painel: consulta cancelada não conta nos resumos', async ({ page }) => {
  await registerClinic(page, 'painel-cancel');
  await createPatient(page, 'Paciente Cancelada');
  await createProfessional(page, 'Dra. Cancelada', 'Clínica geral');
  await page.goto('/agenda');
  await book(page, 'Paciente Cancelada', '23:00');
  await page.getByRole('button', { name: /Paciente Cancelada.*agendada/ }).click();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar: cancelar' }).click();
  await expect(page.getByRole('button', { name: /Paciente Cancelada.*cancelada/ })).toBeVisible();

  await page.goto('/dashboard');
  await expect(stat(page, 'Pacientes ativos')).toHaveText('1'); // já carregou
  await expect(hero(page)).toContainText('0');
  await expect(page.getByText('Tudo em dia')).toBeVisible();
  await expect(page.getByText('Nenhuma consulta agendada para hoje nem para amanhã.')).toBeVisible();
});
