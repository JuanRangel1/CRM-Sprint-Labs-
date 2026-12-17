import {
  isMailJob,
  isMessageJob,
  MAIL_JOB_OPTIONS,
  MAIL_QUEUE,
  MailJob,
  MESSAGE_QUEUE,
  MessageChannel,
  MessageJob,
  REMINDER_QUEUE,
  REMINDER_SCAN_JOB,
  redisConnectionFromUrl,
} from '@crmclinicas/types';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Mailer } from './mailer';
import { ReminderStore, scanReminders } from './reminders';
import { scanStockExpiry, StockExpiryStore } from './stock-expiry';
import type { Messenger } from './messenger';
import { render, renderMessage } from './templates';

export interface Logger {
  info: (o: object, m?: string) => void;
  warn: (o: object, m?: string) => void;
  error: (o: object, m?: string) => void;
}

export interface WorkerOptions {
  redisUrl: string;
  mailer: Mailer;
  /** Entrega de SMS/WhatsApp. Junto de `messageChannel`, liga o canal de mensagens nos lembretes. */
  messenger?: Messenger;
  messageChannel?: MessageChannel;
  /** Sem store, o worker só envia e-mails (útil em testes). */
  store?: ReminderStore;
  /** Aviso diário de validade do estoque. Sem ele, o worker não avisa. */
  stockStore?: StockExpiryStore;
  /** Hora local a partir da qual o aviso do dia pode sair (padrão 7). */
  stockAlertHour?: number;
  reminderScanMinutes?: number;
  /** URL pública do web para o link de confirmação nos lembretes. */
  webUrl?: string;
  /** Sobrescreve o intervalo da varredura (usado nos testes). */
  reminderScanEveryMs?: number;
  log: Logger;
}

/** Mascara o e-mail nos logs (dado pessoal): "maria@x.com" → "m***@x.com". */
export const maskEmail = (email: string) => email.replace(/^(.).*(@.*)$/, '$1***$2');
/** Mascara o celular nos logs: "+5511999998888" → "+*********8888". */
export const maskPhone = (phone: string) => phone.replace(/\d(?=\d{4})/g, '*');

export async function startWorker(opts: WorkerOptions) {
  // maxRetriesPerRequest: null é exigido pelo BullMQ para conexões de Worker
  const connection = { ...redisConnectionFromUrl(opts.redisUrl), maxRetriesPerRequest: null };
  const { log } = opts;

  const mailQueue = new Queue<MailJob>(MAIL_QUEUE, { connection });

  const mailWorker = new Worker<MailJob>(
    MAIL_QUEUE,
    async (job) => {
      // payload inválido nunca melhora com nova tentativa: descarta sem retry
      if (!isMailJob(job.data)) throw new UnrecoverableError('Payload de e-mail inválido');
      const message = render(job.data);
      await opts.mailer.send(job.data.to, message);
      log.info({ jobId: job.id, kind: job.data.kind, to: maskEmail(job.data.to) }, 'e-mail enviado');
    },
    { connection, concurrency: 5 },
  );
  mailWorker.on('failed', (job, err) => {
    const final = job ? job.attemptsMade >= (job.opts.attempts ?? 1) : true;
    log[final ? 'error' : 'warn'](
      { jobId: job?.id, kind: job?.data?.kind, attempt: job?.attemptsMade, final, err: err.message },
      'falha ao enviar e-mail',
    );
  });
  mailWorker.on('error', (err) => log.error({ err: err.message }, 'erro no worker de e-mail'));

  // Mensagens curtas (SMS/WhatsApp): só existe se houver provedor e canal configurados.
  const channelOn = !!(opts.messenger && opts.messageChannel);
  const messageQueue = channelOn ? new Queue<MessageJob>(MESSAGE_QUEUE, { connection }) : undefined;
  const messageWorker = channelOn
    ? new Worker<MessageJob>(
        MESSAGE_QUEUE,
        async (job) => {
          if (!isMessageJob(job.data)) throw new UnrecoverableError('Payload de mensagem inválido');
          const { body, variables } = renderMessage(job.data);
          await (opts.messenger as Messenger).send({ to: job.data.to, channel: job.data.channel, body, templateVariables: variables });
          log.info({ jobId: job.id, channel: job.data.channel, to: maskPhone(job.data.to) }, 'mensagem enviada');
        },
        { connection, concurrency: 5 },
      )
    : undefined;
  messageWorker?.on('failed', (job, err) => {
    const final = job ? job.attemptsMade >= (job.opts.attempts ?? 1) : true;
    // sem payload no log: tem nome e horário do paciente
    log[final ? 'error' : 'warn']({ jobId: job?.id, attempt: job?.attemptsMade, final, err: err.message }, 'falha ao enviar mensagem');
  });
  messageWorker?.on('error', (err) => log.error({ err: err.message }, 'erro no worker de mensagens'));

  let reminderQueue: Queue | undefined;
  let reminderWorker: Worker | undefined;
  if (opts.store) {
    const store = opts.store;
    reminderQueue = new Queue(REMINDER_QUEUE, { connection });
    // upsert é idempotente: reiniciar o worker não cria varreduras duplicadas
    await reminderQueue.upsertJobScheduler(
      'scan-schedule',
      { every: opts.reminderScanEveryMs ?? (opts.reminderScanMinutes ?? 15) * 60_000 },
      { name: REMINDER_SCAN_JOB, opts: { removeOnComplete: true, removeOnFail: { count: 20 } } },
    );
    reminderWorker = new Worker(
      REMINDER_QUEUE,
      async () => {
        const r = await scanReminders(store, async (job) => {
          await mailQueue.add(job.kind, job, MAIL_JOB_OPTIONS);
        }, new Date(), {
          webUrl: opts.webUrl,
          ...(messageQueue && opts.messageChannel
            ? {
                messageChannel: opts.messageChannel,
                enqueueMessage: async (job: MessageJob) => {
                  await messageQueue.add(job.kind, job, MAIL_JOB_OPTIONS);
                },
              }
            : {}),
        });
        if (r.queued || r.failed) log.info(r, 'varredura de lembretes');
        // uma varredura não derruba a outra
        if (opts.stockStore) {
          try {
            const s = await scanStockExpiry(opts.stockStore, async (job) => {
              await mailQueue.add(job.kind, job, MAIL_JOB_OPTIONS);
            }, new Date(), { sendHour: opts.stockAlertHour, webUrl: opts.webUrl });
            if (s.queued || s.failed) log.info(s, 'varredura de validade do estoque');
          } catch (err) {
            log.error({ err: (err as Error).message }, 'falha na varredura de validade do estoque');
          }
        }
      },
      { connection, concurrency: 1 },
    );
    reminderWorker.on('failed', (_job, err) => log.error({ err: err.message }, 'falha na varredura de lembretes'));
    reminderWorker.on('error', (err) => log.error({ err: err.message }, 'erro no worker de lembretes'));
  }

  return {
    mailQueue,
    messageQueue,
    async close() {
      // fecha os workers primeiro (aguarda jobs em andamento) e depois as filas
      await Promise.all([mailWorker.close(), messageWorker?.close(), reminderWorker?.close()]);
      await Promise.all([mailQueue.close(), messageQueue?.close(), reminderQueue?.close()]);
    },
  };
}
