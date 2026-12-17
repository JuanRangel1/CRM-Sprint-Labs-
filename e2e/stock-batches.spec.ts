import { expect, test } from '@playwright/test';
import { registerClinic } from './helpers';

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

test('estoque: entrada com lote e validade, alerta de vencimento e saída automática pelo que vence primeiro', async ({ page }) => {
  await registerClinic(page, 'lotes');
  await page.goto('/stock');
  await page.getByLabel('Nome do item').fill('Vacina Gripe');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  const row = page.getByRole('listitem').filter({ has: page.getByLabel('Saldo de Vacina Gripe') });
  await expect(row.getByLabel('Saldo de Vacina Gripe')).toHaveText('0 un');

  const enter = async (qty: string, lot: string, days: number) => {
    await page.getByLabel('Tipo').selectOption('IN');
    await page.getByLabel('Quantidade').fill(qty);
    await page.getByLabel('Lote (opcional)').fill(lot);
    await page.getByLabel('Validade').fill(iso(days));
    await page.getByRole('button', { name: 'Registrar' }).click();
  };

  await page.getByRole('button', { name: 'Movimentar Vacina Gripe' }).click();
  await enter('5', 'TARDE', 200);
  await expect(row.getByLabel('Saldo de Vacina Gripe')).toHaveText('5 un');
  await enter('3', 'CEDO', 10);
  await expect(row.getByLabel('Saldo de Vacina Gripe')).toHaveText('8 un');

  // painel de validade lista só o lote que vence em até 30 dias
  const panel = page.getByRole('region', { name: 'Lotes vencidos ou perto de vencer' });
  await expect(panel).toContainText('lote CEDO');
  await expect(panel).toContainText('Vence em 10 dias');
  await expect(panel).not.toContainText('TARDE');

  // saída automática de 4: esgota CEDO (3) e tira 1 de TARDE
  await page.getByLabel('Tipo').selectOption('OUT');
  await expect(page.locator('select').filter({ hasText: 'Automático (vence primeiro)' })).toHaveValue('');
  await page.getByLabel('Quantidade').fill('4');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(row.getByLabel('Saldo de Vacina Gripe')).toHaveText('4 un');
  await expect(panel).toHaveCount(0); // CEDO zerou: sem alerta

  // lotes no histórico
  await page.getByRole('button', { name: 'Histórico de Vacina Gripe' }).click();
  await expect(page.getByText(/Lote TARDE: 4 un · validade/)).toBeVisible();
  await expect(page.getByText(/Lote CEDO/)).toHaveCount(0);
});
