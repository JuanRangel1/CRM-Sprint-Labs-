import { expect, test } from '@playwright/test';
import { createPatient, registerClinic } from './helpers';

test('rastreabilidade: saída vinculada a paciente aparece em "Quem recebeu" do lote', async ({ page }) => {
  await registerClinic(page, 'rastreio');
  await createPatient(page, 'Paciente Rastreio');
  await page.goto('/stock');
  await page.getByLabel('Nome do item').fill('Toxina X');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  const row = page.getByRole('listitem').filter({ has: page.getByLabel('Saldo de Toxina X') });

  await page.getByRole('button', { name: 'Movimentar Toxina X' }).click();
  await page.getByLabel('Tipo').selectOption('IN');
  await page.getByLabel('Quantidade').fill('10');
  await page.getByLabel('Lote (opcional)').fill('LOTE-77');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(row.getByLabel('Saldo de Toxina X')).toHaveText('10 un');

  await page.getByLabel('Tipo').selectOption('OUT');
  await page.getByLabel('Quantidade').fill('2');
  await page.getByLabel('Paciente (opcional)').selectOption({ label: 'Paciente Rastreio' });
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(row.getByLabel('Saldo de Toxina X')).toHaveText('8 un');

  await page.getByRole('button', { name: 'Histórico de Toxina X' }).click();
  await page.getByRole('button', { name: 'Quem recebeu' }).click();
  await expect(page.getByRole('list', { name: 'Quem recebeu o lote LOTE-77' })).toContainText('Paciente Rastreio · 2');
});

test('rastreabilidade: o seletor encontra por busca um paciente fora dos primeiros resultados', async ({ page }) => {
  await registerClinic(page, 'rastreio-busca');
  // a lista ordena por nome e pagina em 20: cria em ordem decrescente para o recém-criado sempre cair na 1ª página
  await createPatient(page, 'Zzz Procurado');
  for (let i = 21; i >= 1; i--) await createPatient(page, `Aaa Paciente ${String(i).padStart(2, '0')}`);
  await page.goto('/stock');
  await page.getByLabel('Nome do item').fill('Luva');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByRole('button', { name: 'Movimentar Luva' }).click();
  await page.getByLabel('Quantidade').fill('5');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByLabel('Saldo de Luva')).toHaveText('5 un');
  await page.getByLabel('Tipo').selectOption('OUT');
  await expect(page.getByLabel('Paciente (opcional)').locator('option', { hasText: 'Zzz Procurado' })).toHaveCount(0); // fora da 1ª página
  await page.getByLabel('Buscar paciente').fill('Zzz');
  await page.getByLabel('Paciente (opcional)').selectOption({ label: 'Zzz Procurado' });
  await page.getByLabel('Quantidade').fill('1');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByLabel('Saldo de Luva')).toHaveText('4 un');
});
