import { expect, test } from '@playwright/test';
import { createProfessional, registerClinic } from './helpers';

test('profissionais: cadastra, edita dados e cor, e valida campos obrigatórios', async ({ page }) => {
  await registerClinic(page, 'prof');
  await page.goto('/professionals');
  await expect(page.getByText('Nenhum profissional cadastrado')).toBeVisible();

  // campos obrigatórios
  await page.getByRole('button', { name: 'Novo profissional' }).click();
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText('Informe o nome')).toBeVisible();
  await expect(page.getByText('Informe a especialidade')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await createProfessional(page, 'Dra. Cadastro', 'Dermatologia');
  const card = page.getByRole('listitem').filter({ hasText: 'Dra. Cadastro' });
  await expect(card).toContainText('Dermatologia');
  await expect(card).toContainText('Sem consultas hoje');

  // edição: especialidade, conselho e cor
  await page.getByRole('button', { name: 'Editar Dra. Cadastro' }).click();
  // o campo sugere especialidades, mas aceita texto livre
  await page.getByLabel('Especialidade', { exact: true }).fill('Dermatologia clínica');
  await expect(page.getByRole('option')).toHaveCount(0); // nenhuma sugestão contém o texto inteiro
  await page.getByLabel('Especialidade', { exact: true }).fill('Nutr');
  await page.getByRole('option', { name: 'Nutrição' }).click();
  await expect(page.getByLabel('Especialidade', { exact: true })).toHaveValue('Nutrição');
  await page.getByLabel('Especialidade', { exact: true }).fill('Dermatologia clínica');
  await page.getByLabel('Conselho').fill('CRM');
  await page.getByLabel('Registro').fill('12345');
  await page.getByRole('radio', { name: 'Azul', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(card).toContainText('Dermatologia clínica');
  await expect(card).toContainText('CRM 12345');
  await expect(card.locator('span[aria-hidden]').first()).toHaveCSS('background-color', 'rgb(37, 99, 235)');
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Dra. Cadastro' })).toContainText('CRM 12345');
});
