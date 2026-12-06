import { hashConfirmationToken, newConfirmationToken } from '@crmclinicas/types';
import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { registerClinic } from './helpers';

// O cliente Prisma e o adapter moram em apps/api; resolvemos a partir de lá.
const req = createRequire(path.join(__dirname, '../apps/api/package.json'));
const { PrismaClient } = req('@prisma/client');
const { PrismaPg } = req('@prisma/adapter-pg');

const dbUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL!;

/** Faz o papel do worker: grava o hash do token na consulta (o token em claro só existe aqui e no "e-mail"). */
async function issueToken(clinicId: string, appointmentId: string): Promise<string> {
  const u = new URL(dbUrl);
  const schema = u.searchParams.get('schema') ?? 'public';
  u.searchParams.delete('schema');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: u.toString() }, { schema }) });
  try {
    const token = newConfirmationToken(clinicId);
    await prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT set_config('app.clinic_id', ${clinicId}, true)`;
      await tx.appointment.updateMany({ where: { id: appointmentId, clinicId }, data: { confirmationTokenHash: hashConfirmationToken(token), reminderSentAt: new Date() } });
    });
    return token;
  } finally {
    await prisma.$disconnect();
  }
}

test('paciente confirma e depois cancela pelo link, sem login', async ({ page, browser, baseURL }) => {
  await registerClinic(page, 'conf');
  const post = async (url: string, data: object) => {
    const r = await page.request.post(url, { data, headers: { origin: baseURL! } });
    expect(r.status(), url).toBeLessThan(300);
    return r.json();
  };
  const me = await (await page.request.get('/api/auth/me')).json();
  const patient = await post('/api/patients', { name: 'Maria Souza' });
  const pro = await post('/api/professionals', { name: 'Dra. Ana', specialty: 'Clínica' });
  const startsAt = new Date(Date.now() + 2 * 86_400_000);
  const appt = await post('/api/appointments', {
    patientId: patient.id,
    professionalId: pro.id,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 1_800_000).toISOString(),
  });
  const token = await issueToken(me.clinic.id, appt.id);

  // contexto limpo: quem abre o link é o paciente, sem cookies de sessão
  const patientCtx = await browser.newContext({ baseURL });
  const p = await patientCtx.newPage();
  await p.goto(`/c/${token}`);
  await expect(p.getByRole('heading', { name: 'Olá, Maria!' })).toBeVisible();
  await expect(p.getByText('Aguardando a sua confirmação')).toBeVisible();
  await expect(p.getByText('Dra. Ana')).toBeVisible();

  await p.getByRole('button', { name: 'Confirmar presença' }).click();
  await expect(p.getByText('Consulta confirmada')).toBeVisible();
  await expect(p.getByRole('button', { name: 'Confirmar presença' })).toHaveCount(0);

  await p.getByRole('button', { name: 'Cancelar consulta' }).click();
  await p.getByRole('button', { name: 'Sim, cancelar' }).click();
  await expect(p.getByText('Consulta cancelada')).toBeVisible();
  await expect(p.getByRole('button', { name: 'Cancelar consulta' })).toHaveCount(0);

  // a clínica vê o resultado na agenda e na auditoria
  await page.goto('/audit');
  await expect(page.getByRole('row', { name: /Paciente cancelou pelo link/ })).toBeVisible();

  // link adulterado
  await p.goto(`/c/${token.slice(0, -2)}xx`);
  await expect(p.getByRole('heading', { name: 'Link inválido' })).toBeVisible();
  await patientCtx.close();
});
