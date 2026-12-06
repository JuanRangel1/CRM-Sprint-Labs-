import { expect, test } from '@playwright/test';

const PASSWORD = 'Senha1234';

test('cadastro da clínica → paciente → edição → exportação e anonimização (LGPD)', async ({ page }) => {
  const id = Date.now();
  const ownerEmail = `dono-${id}@example.com`;

  // cadastro da clínica
  await page.goto('/register');
  await page.getByLabel('Nome da clínica').fill(`Clínica Browser ${id}`);
  await page.getByLabel('E-mail da clínica').fill(`clinica-${id}@example.com`);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Seu nome completo').fill('Dona Teste');
  await page.getByLabel('E-mail de acesso').fill(ownerEmail);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirmar senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // novo paciente
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Novo paciente' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Maria da Silva');
  await page.getByLabel('Telefone').fill('11999990000');
  await page.getByRole('button', { name: /^Salvar|Cadastrar/ }).first().click();
  await page.getByRole('link', { name: 'Maria da Silva' }).click();
  await expect(page.getByRole('heading', { name: 'Maria da Silva' })).toBeVisible();

  // edição do cadastro
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Maria da Silva Santos');
  await page.getByLabel('E-mail').fill('maria@example.com');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Maria da Silva Santos' })).toBeVisible();
  await expect(page.getByText('maria@example.com')).toBeVisible();

  // exportação (download do JSON; sem prontuário, pois o dono não tem autorização)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar dados do titular' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^paciente-.*\.json$/);
  await expect(page.getByText(/prontuário não foi incluído/)).toBeVisible();

  // anonimização exige motivo e digitar o nome
  await page.getByRole('button', { name: 'Anonimizar paciente' }).click();
  const confirm = page.getByRole('button', { name: 'Anonimizar definitivamente' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Motivo (ficará na auditoria)').fill('Pedido do titular (art. 18)');
  await page.getByLabel(/Digite o nome do paciente/).fill('Maria da Silva Santos');
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page.getByText(/Dados pessoais anonimizados em/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Paciente anonimizado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar cadastro' })).toHaveCount(0);
  await expect(page.getByText('maria@example.com')).toHaveCount(0);
});

test('rota protegida sem sessão redireciona para o login', async ({ page }) => {
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/login/);
});
