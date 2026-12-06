import { expect, test } from '@playwright/test';
import { createPatient, login, mailLink, PASSWORD, registerClinic } from './helpers';

test('prontuário: proprietário não acessa; profissional convidado define a senha, registra e corrige por adendo', async ({ page, browser }) => {
  const { id } = await registerClinic(page, 'prontuario');

  // painel do proprietário
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite), / })).toBeVisible();
  await createPatient(page, 'Paciente Prontuário');

  // sem autorização explícita, o proprietário não vê o prontuário
  await page.getByRole('link', { name: 'Paciente Prontuário' }).click();
  await expect(page.getByText('Você não tem autorização para acessar prontuários')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo registro' })).toHaveCount(0);

  // convida um profissional
  const email = `dra-${id}@example.com`;
  await page.goto('/team');
  await page.getByRole('button', { name: 'Convidar usuário' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Dra. Helena Prontuário');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Papel').selectOption({ label: 'Profissional' });
  await page.getByRole('button', { name: 'Enviar convite' }).click();
  await expect(page.getByRole('row', { name: /Helena/ })).toContainText('Profissional');

  // a convidada abre o "e-mail", define a senha e entra (outro navegador, sem a sessão do dono)
  const link = await mailLink('user-invite', email);
  const ctx = await browser.newContext();
  const dra = await ctx.newPage();
  await dra.goto(link);
  await dra.getByLabel('Nova senha').fill(PASSWORD);
  await dra.getByLabel('Confirmar senha').fill(PASSWORD);
  await dra.getByRole('button', { name: 'Redefinir senha' }).click();
  await expect(dra).toHaveURL(/\/login/);
  await login(dra, email);
  await expect(dra).toHaveURL(/\/dashboard/);
  await expect(dra.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite), Dra./ })).toBeVisible();

  // registra a evolução
  await dra.goto('/patients');
  await dra.getByRole('link', { name: 'Paciente Prontuário' }).click();
  await expect(dra.getByText('Nenhum registro ainda.')).toBeVisible();
  await dra.getByRole('button', { name: 'Novo registro' }).click();
  await dra.getByLabel('Título (opcional)').fill('Primeira consulta');
  await dra.getByLabel('Evolução').fill('Queixa de cefaleia há 3 dias.\nSem febre.');
  await dra.getByRole('button', { name: 'Salvar registro' }).click();
  await expect(dra.getByText('Primeira consulta')).toBeVisible();
  await expect(dra.getByText('Queixa de cefaleia há 3 dias.')).toBeVisible();
  const main = dra.getByRole('main'); // o menu lateral também mostra nome e papel
  await expect(main.getByText('Dra. Helena Prontuário · Profissional')).toBeVisible();

  // não há como editar nem apagar: só adendo
  await expect(dra.getByRole('button', { name: /editar|apagar|excluir/i })).toHaveCount(0);
  await dra.getByRole('button', { name: 'Adicionar adendo' }).click();
  await expect(dra.getByText('O original é preservado.')).toBeVisible();
  await dra.getByLabel('Evolução').fill('Correção: cefaleia há 5 dias, não 3.');
  await dra.getByRole('button', { name: 'Salvar registro' }).click();

  await expect(dra.getByText('Correção: cefaleia há 5 dias, não 3.')).toBeVisible();
  await expect(dra.getByText(/^Adendo a /)).toBeVisible();
  await expect(dra.getByText('Queixa de cefaleia há 3 dias.')).toBeVisible(); // o original continua lá

  // a ordem é do mais novo para o mais antigo
  const items = main.getByRole('listitem').filter({ hasText: /Dra\. Helena Prontuário · Profissional/ });
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('Correção: cefaleia há 5 dias');
  await expect(items.last()).toContainText('Queixa de cefaleia há 3 dias.');
  await ctx.close();
});
