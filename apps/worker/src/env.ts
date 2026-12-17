import type { MessageChannel } from '@crmclinicas/types';
import type { TwilioConfig } from './messenger';

export interface WorkerEnv {
  nodeEnv: string;
  isProduction: boolean;
  redisUrl: string;
  mailFrom: string;
  smtp: { host: string; port: number; secure: boolean; user?: string; pass?: string } | null;
  reminderScanMinutes: number;
  /** Hora local (0–23) a partir da qual sai o aviso diário de validade do estoque. */
  stockAlertHour: number;
  /** Canal de lembretes por mensagem curta. `null` = desligado (só e-mail). */
  messageChannel: MessageChannel | null;
  /** Credenciais do provedor (Twilio). Sem elas, fora de produção as mensagens só vão para o log. */
  twilio: TwilioConfig | null;
  /** URL pública do web, usada no link de confirmação dos lembretes. Opcional. */
  webUrl: string | null;
}

function int(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function hour(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

export function loadEnv(): WorkerEnv {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) throw new Error('REDIS_URL é obrigatória');

  const host = process.env.SMTP_HOST;
  // Em produção, sem SMTP o worker "consumiria" e-mails sem entregá-los:
  // melhor não subir do que perder convites e redefinições em silêncio.
  if (isProduction && !host) throw new Error('SMTP_HOST é obrigatória em produção');

  const channelRaw = process.env.MESSAGING_CHANNEL;
  if (channelRaw && channelRaw !== 'sms' && channelRaw !== 'whatsapp') throw new Error('MESSAGING_CHANNEL deve ser "sms" ou "whatsapp"');
  const messageChannel = (channelRaw || null) as MessageChannel | null;
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
  const twilio = sid && token && from ? { accountSid: sid, authToken: token, from, whatsappContentSid: process.env.TWILIO_WHATSAPP_CONTENT_SID || undefined } : null;
  // Mesma lógica do SMTP: em produção, canal ligado sem credenciais perderia lembretes em silêncio.
  if (isProduction && messageChannel && !twilio) throw new Error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_FROM são obrigatórias com MESSAGING_CHANNEL em produção');

  const port = int('SMTP_PORT', 587);
  return {
    nodeEnv,
    isProduction,
    redisUrl,
    mailFrom: process.env.MAIL_FROM ?? 'CRMCLINICAS <no-reply@localhost>',
    smtp: host
      ? {
          host,
          port,
          secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
          user: process.env.SMTP_USER || undefined,
          pass: process.env.SMTP_PASS || undefined,
        }
      : null,
    reminderScanMinutes: int('REMINDER_SCAN_MINUTES', 15),
    stockAlertHour: hour('STOCK_ALERT_HOUR', 7),
    messageChannel,
    twilio,
    webUrl: /^https?:\/\//.test(process.env.WEB_URL ?? '') ? (process.env.WEB_URL as string) : null,
  };
}
