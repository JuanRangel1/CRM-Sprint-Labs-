import { expect, Page } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';

export const PASSWORD = 'Senha1234';
let n = 0;

/** Cadastra uma clínica nova pela interface e deixa a sessão aberta no painel. */
export async function registerClinic(page: Page, label: string) {
  n += 1;
  const id = `${Date.now()}${n}`;
  const ownerEmail = `${label}-${id}@example.com`;
  await page.goto('/register');
  // etapa 1: sobre a clínica
  await page.getByLabel('Nome da clínica').fill(`Clínica ${label} ${id}`);
  await page.getByLabel('E-mail da clínica').fill(`clinica-${id}@example.com`);
  await page.getByRole('button', { name: 'Continuar' }).click();
  // etapa 2: acesso do proprietário
  await page.getByLabel('Seu nome completo').fill('Dona Teste');
  await page.getByLabel('E-mail de acesso').fill(ownerEmail);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirmar senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return { id, ownerEmail };
}

export async function createPatient(page: Page, name: string) {
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Novo paciente' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('link', { name })).toBeVisible();
}

export async function createProfessional(page: Page, name: string, specialty: string) {
  await page.goto('/professionals');
  await page.getByRole('button', { name: 'Novo profissional' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByLabel('Especialidade', { exact: true }).fill(specialty);
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText(name).first()).toBeVisible();
}

/**
 * Lê, na fila de e-mail (Redis), o link do último job de `kind` enviado a `to`.
 * Nos testes o worker não roda, então o job fica na fila: é assim que o teste "abre o e-mail".
 * (bullmq só resolve a partir de apps/api no monorepo.)
 */
export async function mailLink(kind: 'password-reset' | 'user-invite', to: string): Promise<string> {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL é necessária para ler os e-mails dos testes');
  const req = createRequire(path.resolve(__dirname, '../apps/api/package.json'));
  const { Queue } = req('bullmq');
  const u = new URL(url);
  const queue = new Queue('mail', { connection: { host: u.hostname, port: Number(u.port || 6379), db: Number(u.pathname.slice(1) || 0) } });
  try {
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      const jobs = await queue.getJobs(['waiting', 'delayed', 'active', 'completed'], 0, 200, false);
      const mine = jobs.filter((j: { data: { kind: string; to: string } }) => j.data.kind === kind && j.data.to === to);
      if (mine.length) return mine[0].data.link as string; // getJobs devolve do mais novo ao mais antigo
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`E-mail ${kind} para ${to} não apareceu na fila`);
  } finally {
    await queue.close();
  }
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar no painel' }).click();
}

/** Abre o painel "Novo agendamento", escolhe o paciente pela busca e agenda para o horário dado. */
export async function book(page: Page, patient: string, time: string) {
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo agendamento' });
  await dialog.getByPlaceholder('Buscar paciente pelo nome').fill(patient);
  await dialog.getByRole('option', { name: new RegExp(patient) }).click();
  await dialog.getByLabel('Profissional').selectOption({ index: 1 });
  await dialog.getByLabel('Horário').fill(time);
  await dialog.getByRole('button', { name: 'Agendar' }).click();
  return dialog;
}
