/**
 * Integração com Redis REAL. Só roda quando REDIS_URL está definida
 * (ex.: REDIS_URL=redis://127.0.0.1:6379/15 pnpm --filter @crmclinicas/worker test).
 * Usa o banco 15 do Redis e o esvazia: nunca aponte para um Redis com dados.
 */
import { MAIL_QUEUE, MailJob, MESSAGE_QUEUE, MessageJob, REMINDER_QUEUE, redisConnectionFromUrl } from '@crmclinicas/types';
import { Queue } from 'bullmq';
import type { Mailer } from './mailer';
import type { Messenger, OutgoingMessage } from './messenger';
import type { ReminderCandidate, ReminderStore } from './reminders';
import type { Rendered } from './templates';
import type { StockExpiryStore } from './stock-expiry';
import { startWorker } from './worker';

const REDIS_URL = process.env.REDIS_URL;
const d = REDIS_URL ? describe : describe.skip;

const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

async function waitFor(cond: () => boolean | Promise<boolean>, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('waitFor: tempo esgotado');
}

class FakeMailer implements Mailer {
  sent: { to: string; message: Rendered }[] = [];
  calls = 0;
  failFirst = 0;
  async send(to: string, message: Rendered) {
    this.calls++;
    if (this.calls <= this.failFirst) throw new Error('SMTP indisponível');
    this.sent.push({ to, message });
  }
}

d('worker com Redis real', () => {
  jest.setTimeout(30_000);
  let handle: Awaited<ReturnType<typeof startWorker>> | undefined;

  async function clean() {
    const connection = redisConnectionFromUrl(REDIS_URL as string);
    for (const name of [MAIL_QUEUE, REMINDER_QUEUE, MESSAGE_QUEUE]) {
      const q = new Queue(name, { connection });
      await q.obliterate({ force: true });
      await q.close();
    }
  }

  beforeEach(clean);
  afterEach(async () => {
    await handle?.close();
    handle = undefined;
  });

  it('consome o job, renderiza e envia para o destinatário certo', async () => {
    const mailer = new FakeMailer();
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, log: silent });
    await handle.mailQueue.add('password-reset', { kind: 'password-reset', to: 'ana@example.com', link: 'https://app.exemplo.com/reset-password?token=t0k3n' } satisfies MailJob);

    await waitFor(() => mailer.sent.length === 1);
    expect(mailer.sent[0].to).toBe('ana@example.com');
    expect(mailer.sent[0].message.text).toContain('https://app.exemplo.com/reset-password?token=t0k3n');
  });

  it('tenta de novo com backoff quando o SMTP falha e entrega na tentativa seguinte', async () => {
    const mailer = new FakeMailer();
    mailer.failFirst = 2;
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, log: silent });
    await handle.mailQueue.add(
      'user-invite',
      { kind: 'user-invite', to: 'rita@example.com', link: 'https://app.exemplo.com/x', clinicName: 'Clínica Sol' },
      { attempts: 5, backoff: { type: 'exponential', delay: 50 } },
    );

    await waitFor(() => mailer.sent.length === 1);
    expect(mailer.calls).toBe(3); // 2 falhas + 1 sucesso
    expect(mailer.sent).toHaveLength(1); // entregue uma única vez
  });

  it('desiste depois de esgotar as tentativas e mantém o job como falho', async () => {
    const mailer = new FakeMailer();
    mailer.failFirst = 99;
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, log: silent });
    const job = await handle.mailQueue.add(
      'password-reset',
      { kind: 'password-reset', to: 'a@b.com', link: 'https://x.com/a' },
      { attempts: 3, backoff: { type: 'fixed', delay: 30 } },
    );

    await waitFor(async () => (await handle!.mailQueue.getJob(job.id as string))?.finishedOn !== undefined);
    expect(mailer.calls).toBe(3);
    expect(mailer.sent).toHaveLength(0);
    expect(await (await handle.mailQueue.getJob(job.id as string))!.isFailed()).toBe(true);
  });

  it('payload inválido é descartado na hora, sem retry e sem enviar nada', async () => {
    const mailer = new FakeMailer();
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, log: silent });
    const job = await handle.mailQueue.add('x', { kind: 'password-reset', to: 'sem-arroba', link: 'x' } as MailJob, { attempts: 5, backoff: { type: 'fixed', delay: 30 } });

    await waitFor(async () => (await handle!.mailQueue.getJob(job.id as string))?.finishedOn !== undefined);
    const stored = await handle.mailQueue.getJob(job.id as string);
    expect(await stored!.isFailed()).toBe(true);
    expect(stored!.attemptsMade).toBe(1);
    expect(mailer.calls).toBe(0);
  });

  it('varredura de lembretes enfileira o e-mail uma única vez, mesmo com várias varreduras', async () => {
    const mailer = new FakeMailer();
    let claimed = false;
    const candidate: ReminderCandidate = {
      id: 'appt-1',
      clinicId: '11111111-1111-4111-8111-111111111111',
      status: 'CONFIRMED',
      startsAt: new Date(Date.now() + 10 * 3_600_000),
      reminderSentAt: null,
      patientName: 'Maria',
      patientEmail: 'maria@example.com',
      professionalName: 'Dr. João',
      clinicName: 'Clínica Sol',
      timeZone: 'America/Sao_Paulo',
    };
    const store: ReminderStore = {
      async findCandidates() {
        return [candidate];
      },
      async claim() {
        if (claimed) return false;
        claimed = true;
        return true;
      },
      async release() {
        claimed = false;
      },
    };
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, store, reminderScanEveryMs: 150, log: silent });

    await waitFor(() => mailer.sent.length >= 1);
    await new Promise((r) => setTimeout(r, 900)); // várias varreduras depois
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe('maria@example.com');
    expect(mailer.sent[0].message.subject).toContain('Clínica Sol');
    expect(mailer.sent[0].message.text).toContain('Dr. João');
  });

  it('reiniciar o worker não duplica o agendamento da varredura', async () => {
    const store: ReminderStore = { findCandidates: async () => [], claim: async () => false, release: async () => undefined };
    for (let i = 0; i < 3; i++) {
      const h = await startWorker({ redisUrl: REDIS_URL as string, mailer: new FakeMailer(), store, reminderScanEveryMs: 60_000, log: silent });
      await h.close();
    }
    const q = new Queue(REMINDER_QUEUE, { connection: redisConnectionFromUrl(REDIS_URL as string) });
    const schedulers = await q.getJobSchedulers();
    await q.close();
    expect(schedulers).toHaveLength(1);
  });

  it('aviso de validade do estoque: sai pela fila, uma vez, e renderiza o e-mail', async () => {
    const mailer = new FakeMailer();
    let claimed = false;
    const stockStore: StockExpiryStore = {
      findClinics: async () => [{ id: 'c1', name: 'Clínica Sol', timeZone: 'America/Sao_Paulo', lastSentOn: null }],
      claim: async () => (claimed ? false : (claimed = true)),
      release: async () => void (claimed = false),
      findLots: async () => [{ itemName: 'Vacina Gripe', lotCode: 'L9', quantity: 3, unit: 'dose', expiresAt: '2020-01-01' }],
      findRecipients: async () => ['dono@sol.com', 'gerente@sol.com'],
    };
    const store: ReminderStore = { findCandidates: async () => [], claim: async () => false, release: async () => undefined };
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, store, stockStore, stockAlertHour: 0, reminderScanEveryMs: 150, log: silent });

    await waitFor(() => mailer.sent.length >= 2);
    await new Promise((r) => setTimeout(r, 700)); // várias varreduras depois
    expect(mailer.sent.map((m) => m.to).sort()).toEqual(['dono@sol.com', 'gerente@sol.com']);
    expect(mailer.sent[0].message.subject).toContain('1 vencido');
    expect(mailer.sent[0].message.text).toContain('Vacina Gripe (lote L9)');
  });

  it('falha na varredura de estoque não impede os lembretes de consulta', async () => {
    const mailer = new FakeMailer();
    const stockStore: StockExpiryStore = {
      findClinics: async () => {
        throw new Error('banco fora do ar');
      },
      claim: async () => false,
      release: async () => undefined,
      findLots: async () => [],
      findRecipients: async () => [],
    };
    let claimed = false;
    const store: ReminderStore = {
      async findCandidates() {
        return [{ id: 'a1', clinicId: 'c1', status: 'SCHEDULED', startsAt: new Date(Date.now() + 5 * 3_600_000), reminderSentAt: null, patientName: 'Maria', patientEmail: 'maria@example.com', professionalName: 'Dr. João', clinicName: 'Clínica Sol', timeZone: 'America/Sao_Paulo' }];
      },
      async claim() {
        return claimed ? false : (claimed = true);
      },
      async release() {
        claimed = false;
      },
    };
    handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, store, stockStore, reminderScanEveryMs: 150, log: silent });
    await waitFor(() => mailer.sent.length >= 1);
    expect(mailer.sent[0].to).toBe('maria@example.com');
  });

  describe('mensagens curtas (SMS/WhatsApp)', () => {
    class FakeMessenger implements Messenger {
      sent: OutgoingMessage[] = [];
      calls = 0;
      failFirst = 0;
      async send(m: OutgoingMessage) {
        this.calls++;
        if (this.calls <= this.failFirst) throw new Error('provedor indisponível');
        this.sent.push(m);
      }
    }
    const job: MessageJob = { kind: 'appointment-reminder', to: '+5511999998888', channel: 'sms', patientName: 'Maria da Silva', clinicName: 'Clínica Sol', professionalName: 'Dr. João', startsAtIso: '2026-11-24T17:30:00Z', timeZone: 'America/Sao_Paulo', confirmUrl: 'https://app.exemplo.com/c/t.k' };

    it('consome, renderiza o texto e entrega ao provedor', async () => {
      const messenger = new FakeMessenger();
      handle = await startWorker({ redisUrl: REDIS_URL as string, mailer: new FakeMailer(), messenger, messageChannel: 'sms', log: silent });
      await handle.messageQueue!.add(job.kind, job);
      await waitFor(() => messenger.sent.length >= 1);
      expect(messenger.sent[0]).toMatchObject({ to: '+5511999998888', channel: 'sms' });
      expect(messenger.sent[0].body).toContain('Maria,');
      expect(messenger.sent[0].body).toContain('https://app.exemplo.com/c/t.k');
    });

    it('tenta de novo se o provedor falha, e entrega uma vez', async () => {
      const messenger = new FakeMessenger();
      messenger.failFirst = 1;
      handle = await startWorker({ redisUrl: REDIS_URL as string, mailer: new FakeMailer(), messenger, messageChannel: 'sms', log: silent });
      await handle.messageQueue!.add(job.kind, job, { attempts: 3, backoff: { type: 'fixed', delay: 100 } });
      await waitFor(() => messenger.sent.length >= 1, 10_000);
      expect(messenger.calls).toBe(2);
      expect(messenger.sent).toHaveLength(1);
    });

    it('payload inválido é descartado sem chamar o provedor', async () => {
      const messenger = new FakeMessenger();
      handle = await startWorker({ redisUrl: REDIS_URL as string, mailer: new FakeMailer(), messenger, messageChannel: 'sms', log: silent });
      await handle.messageQueue!.add('x', { ...job, to: 'abc' } as never, { attempts: 3, backoff: { type: 'fixed', delay: 50 } });
      await new Promise((r) => setTimeout(r, 700));
      expect(messenger.calls).toBe(0);
    });

    it('sem canal configurado, não existe fila de mensagens', async () => {
      handle = await startWorker({ redisUrl: REDIS_URL as string, mailer: new FakeMailer(), log: silent });
      expect(handle.messageQueue).toBeUndefined();
    });

    it('a varredura de lembretes entrega e-mail e SMS do mesmo paciente, uma vez', async () => {
      const mailer = new FakeMailer();
      const messenger = new FakeMessenger();
      let claimed = false;
      const store: ReminderStore = {
        async findCandidates() {
          return [{ id: 'a1', clinicId: 'c1', status: 'SCHEDULED', startsAt: new Date(Date.now() + 5 * 3_600_000), reminderSentAt: null, patientName: 'Maria', patientEmail: 'maria@example.com', patientPhone: '(11) 99999-8888', messagingConsent: true, professionalName: 'Dr. João', clinicName: 'Clínica Sol', timeZone: 'America/Sao_Paulo' }];
        },
        async claim() {
          return claimed ? false : (claimed = true);
        },
        async release() {
          claimed = false;
        },
      };
      handle = await startWorker({ redisUrl: REDIS_URL as string, mailer, messenger, messageChannel: 'whatsapp', store, reminderScanEveryMs: 150, log: silent });
      await waitFor(() => mailer.sent.length >= 1 && messenger.sent.length >= 1);
      await new Promise((r) => setTimeout(r, 700));
      expect(mailer.sent).toHaveLength(1);
      expect(messenger.sent).toHaveLength(1);
      expect(messenger.sent[0]).toMatchObject({ to: '+5511999998888', channel: 'whatsapp' });
    });
  });
});
