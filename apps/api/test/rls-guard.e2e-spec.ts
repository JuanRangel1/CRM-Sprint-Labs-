import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertRlsEnforced, rlsBypassReason } from '../src/prisma/rls-guard';
import { createApp } from './helpers';

describe('Trava de RLS na inicialização (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    ({ app, prisma } = await createApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('descreve o motivo para superusuário e BYPASSRLS, e aceita papel comum', () => {
    expect(rlsBypassReason({ role: 'a', rolsuper: true, rolbypassrls: true })).toMatch(/superusuário/);
    expect(rlsBypassReason({ role: 'a', rolsuper: false, rolbypassrls: true })).toMatch(/BYPASSRLS/);
    expect(rlsBypassReason({ role: 'a', rolsuper: false, rolbypassrls: false })).toBeNull();
  });

  it('no banco real: recusa o papel que ignora a RLS e aceita crm_app', async () => {
    const [{ role }] = await prisma.$queryRaw<{ role: string }[]>`SELECT current_user::text AS role`;
    if (role === 'crm_app') await expect(assertRlsEnforced(prisma)).resolves.toBeUndefined();
    else await expect(assertRlsEnforced(prisma)).rejects.toThrow(/Banco mal configurado/);
  });
});
