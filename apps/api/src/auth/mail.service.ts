import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { MAIL_JOB_OPTIONS, MAIL_QUEUE, MailJob, redisConnectionFromUrl } from '@crmclinicas/types';
import { Queue } from 'bullmq';
import { env } from '../config/env';

const ENQUEUE_TIMEOUT_MS = 3_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Fila não respondeu em ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Ponto único de saída de e-mails. A API NÃO envia e-mail: ela só coloca um
 * job na fila (Redis) e o apps/worker faz o envio por SMTP, com tentativas e
 * backoff. Se a fila estiver indisponível, a requisição do usuário não falha
 * (e a resposta continua igual, o que também evita enumeração de contas): o
 * erro vai para o log e, fora de produção, o link é impresso para facilitar o
 * desenvolvimento.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private queue?: Queue<MailJob>;

  async sendPasswordReset(to: string, token: string): Promise<void> {
    const link = `${env.webUrl}/reset-password?token=${token}`;
    await this.enqueue({ kind: 'password-reset', to, link });
  }

  async sendInvite(to: string, token: string, clinicName: string): Promise<void> {
    const link = `${env.webUrl}/reset-password?token=${token}`;
    await this.enqueue({ kind: 'user-invite', to, link, clinicName });
  }

  async onModuleDestroy() {
    const queue = this.queue;
    if (!queue) return;
    // com o Redis fora do ar, close() pode nunca terminar e travar o desligamento da API
    await withTimeout(queue.close(), 2_000).catch(() => queue.disconnect().catch(() => undefined));
  }

  private getQueue(): Queue<MailJob> | null {
    const url = env.redisUrl;
    if (!url) return null;
    if (!this.queue) {
      this.queue = new Queue<MailJob>(MAIL_QUEUE, {
        // sem fila offline: se o Redis cair, falha rápido em vez de pendurar a requisição
        connection: { ...redisConnectionFromUrl(url), enableOfflineQueue: false },
      });
      // sem este listener, um erro de conexão derrubaria o processo
      this.queue.on('error', (err) => this.logger.error({ msg: 'mail_queue_error', err: err.message }));
    }
    return this.queue;
  }

  /** Nunca lança nem rejeita: qualquer falha (inclusive REDIS_URL malformada) vira log. */
  private async enqueue(job: MailJob): Promise<void> {
    try {
      const queue = this.getQueue();
      if (!queue) {
        this.fallback(job, 'REDIS_URL não configurada');
        return;
      }
      await withTimeout(queue.add(job.kind, job, MAIL_JOB_OPTIONS), ENQUEUE_TIMEOUT_MS);
    } catch (err) {
      this.fallback(job, (err as Error).message);
    }
  }

  private fallback(job: MailJob, reason: string) {
    // nunca registra o link em produção: ele contém um token de uso único
    if (env.isProduction) {
      this.logger.error({ msg: 'mail_not_queued', kind: job.kind, reason });
      return;
    }
    this.logger.warn({ msg: 'mail_not_queued', kind: job.kind, reason, to: job.to, link: 'link' in job ? job.link : undefined });
  }
}
