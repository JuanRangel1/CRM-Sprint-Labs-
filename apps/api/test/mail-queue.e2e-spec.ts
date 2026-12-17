/**
 * MailService contra Redis REAL (REDIS_URL) e contra Redis fora do ar.
 * Não precisa de banco. Roda só com REDIS_URL definida (banco 15, é esvaziado).
 */
import { MAIL_QUEUE, redisConnectionFromUrl } from '@crmclinicas/types';
import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { MailService } from '../src/auth/mail.service';

const REAL = process.env.REDIS_URL;
const d = REAL ? describe : describe.skip;

d('MailService + fila (e2e)', () => {
  const saved = { redis: process.env.REDIS_URL, node: process.env.NODE_ENV, web: process.env.WEB_URL };
  let service: MailService;

  beforeEach(async () => {
    process.env.REDIS_URL = REAL;
    process.env.WEB_URL = 'https://app.exemplo.com';
    process.env.NODE_ENV = 'test';
    const q = new Queue(MAIL_QUEUE, { connection: redisConnectionFromUrl(REAL as string) });
    await q.obliterate({ force: true });
    await q.close();
    service = new MailService();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    jest.restoreAllMocks();
    process.env.REDIS_URL = saved.redis;
    process.env.NODE_ENV = saved.node;
    process.env.WEB_URL = saved.web;
  });

  it('enfileira reset de senha e convite com o link, a política de retry e sem sobras', async () => {
    await service.sendPasswordReset('ana@example.com', 'TOKEN123');
    await service.sendInvite('rita@example.com', 'TOKEN456', 'Clínica Sol');

    const q = new Queue(MAIL_QUEUE, { connection: redisConnectionFromUrl(REAL as string) });
    const jobs = await q.getJobs(['waiting']);
    await q.close();
    const byKind = Object.fromEntries(jobs.map((j) => [j.data.kind, j]));

    expect(jobs).toHaveLength(2);
    expect(byKind['password-reset'].data).toEqual({
      kind: 'password-reset',
      to: 'ana@example.com',
      link: 'https://app.exemplo.com/reset-password?token=TOKEN123',
    });
    expect(byKind['user-invite'].data).toMatchObject({ to: 'rita@example.com', clinicName: 'Clínica Sol', link: 'https://app.exemplo.com/reset-password?token=TOKEN456' });
    expect(byKind['password-reset'].opts.attempts).toBe(5);
    expect(byKind['password-reset'].opts.backoff).toEqual({ type: 'exponential', delay: 10_000 });
    expect(byKind['password-reset'].opts.removeOnComplete).toBe(true);
  });

  it('com o Redis fora do ar a chamada NÃO lança e responde rápido (a requisição do usuário não quebra)', async () => {
    process.env.REDIS_URL = 'redis://127.0.0.1:6399/0'; // porta sem ninguém ouvindo
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const dead = new MailService();
    const t0 = Date.now();
    await expect(dead.sendPasswordReset('ana@example.com', 'T')).resolves.toBeUndefined();
    expect(Date.now() - t0).toBeLessThan(4500);
    expect(warn).toHaveBeenCalled(); // registrou o problema
    await dead.onModuleDestroy();
  });

  it('REDIS_URL malformada também não lança (nada de rejeição não tratada)', async () => {
    process.env.REDIS_URL = 'isto-nao-e-uma-url';
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(new MailService().sendPasswordReset('a@b.com', 'T')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('desligar com o Redis fora do ar não trava (onModuleDestroy tem limite de tempo)', async () => {
    process.env.REDIS_URL = 'redis://127.0.0.1:6399/0';
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const dead = new MailService();
    await dead.sendPasswordReset('a@b.com', 'T');
    const t0 = Date.now();
    await dead.onModuleDestroy();
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it('sem REDIS_URL também não lança', async () => {
    delete process.env.REDIS_URL;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(new MailService().sendInvite('a@b.com', 'T', 'C')).resolves.toBeUndefined();
  });

  it('em produção, falha na fila NUNCA registra o link (token) no log', async () => {
    process.env.NODE_ENV = 'production';
    process.env.REDIS_URL = 'redis://127.0.0.1:6399/0';
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const dead = new MailService();
    await dead.sendPasswordReset('ana@example.com', 'SEGREDO-NO-LINK');
    const logged = JSON.stringify([...error.mock.calls, ...warn.mock.calls]);
    expect(error).toHaveBeenCalled();
    expect(logged).not.toContain('SEGREDO-NO-LINK');
    expect(logged).not.toContain('reset-password');
    await dead.onModuleDestroy();
  });
});
