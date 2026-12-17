import nodemailer from 'nodemailer';
import type { Rendered } from './templates';
import type { WorkerEnv } from './env';

export interface Mailer {
  send(to: string, message: Rendered): Promise<void>;
}

/**
 * SMTP genérico (funciona com qualquer provedor: Resend, SES, SendGrid,
 * Mailgun, Gmail Workspace…). Sem SMTP_HOST (só fora de produção, ver env.ts)
 * as mensagens são apenas registradas no log para desenvolvimento.
 */
export function createMailer(env: WorkerEnv, log: { info: (o: object, m?: string) => void }): Mailer {
  if (!env.smtp) {
    return {
      async send(to, message) {
        log.info({ to, subject: message.subject, text: message.text }, 'e-mail (modo desenvolvimento, não enviado)');
      },
    };
  }

  const transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  return {
    async send(to, message) {
      await transport.sendMail({ from: env.mailFrom, to, subject: message.subject, text: message.text, html: message.html });
    },
  };
}
