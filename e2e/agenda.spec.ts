import { expect, test } from '@playwright/test';
import { book, createPatient, createProfessional, registerClinic } from './helpers';

test('agenda: agenda consulta, muda o status e bloqueia conflito de horário', async ({ page }) => {
  await registerClinic(page, 'agenda');
  await createPatient(page, 'Paciente Agenda');
  await createProfessional(page, 'Dra. Agenda', 'Dermatologia');

  await page.goto('/agenda');
  await book(page, 'Paciente Agenda', '14:00');

  // a consulta aparece na grade, ainda só agendada
  const block = page.getByRole('button', { name: /Paciente Agenda.*agendada/ });
  await expect(block).toBeVisible();

  // muda o status pelo painel da consulta
  await block.click();
  await page.getByRole('button', { name: 'Confirmar consulta' }).click();
  await expect(page.getByRole('button', { name: /Paciente Agenda.*confirmada/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Paciente Agenda.*confirmada/ })).toBeVisible();

  // mesmo profissional e horário: a API recusa e o painel mostra o motivo
  const dialog = await book(page, 'Paciente Agenda', '14:00');
  await expect(dialog.getByText('O profissional já possui agendamento neste horário')).toBeVisible();
});

test('agenda: cancelar pede confirmação e pode ser desfeito', async ({ page }) => {
  await registerClinic(page, 'agenda-cancel');
  await createPatient(page, 'Paciente Desfaz');
  await createProfessional(page, 'Dr. Desfaz', 'Clínica geral');

  await page.goto('/agenda');
  await book(page, 'Paciente Desfaz', '10:00');
  await page.getByRole('button', { name: /Paciente Desfaz.*agendada/ }).click();

  // o primeiro clique só pede a confirmação; nada muda ainda
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirmar: cancelar' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar: cancelar' }).click();
  await expect(page.getByRole('button', { name: /Paciente Desfaz.*cancelada/ })).toBeVisible();

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('button', { name: /Paciente Desfaz.*agendada/ })).toBeVisible();
});
