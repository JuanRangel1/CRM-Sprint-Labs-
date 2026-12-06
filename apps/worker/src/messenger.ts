import type { MessageChannel } from '@crmclinicas/types';
import { UnrecoverableError } from 'bullmq';
import type { WorkerEnv } from './env';

export interface OutgoingMessage {
  /** E.164 */
  to: string;
  channel: MessageChannel;
  /** Texto livre (SMS, ou WhatsApp dentro da janela de sessão/sandbox). */
  body: string;
  /** Variáveis do template aprovado (WhatsApp), na ordem 1..n. */
  templateVariables: string[];
}

export interface Messenger {
  send(message: OutgoingMessage): Promise<void>;
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  /** Número remetente em E.164, ou um Messaging Service SID (MG…) para SMS. */
  from: string;
  /** Content SID (HX…) do template aprovado de WhatsApp. Sem ele, o WhatsApp vai como texto livre. */
  whatsappContentSid?: string;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/**
 * Twilio (SMS e WhatsApp) via API REST, sem SDK. Erros de pedido (4xx, menos 429) nunca melhoram
 * com nova tentativa (número inválido, remetente não habilitado…): viram UnrecoverableError.
 * 429 e 5xx são temporários e seguem a política de retry da fila. O corpo da mensagem NUNCA vai
 * para o log nem para a mensagem de erro (contém nome e horário do paciente).
 */
export class TwilioMessenger implements Messenger {
  constructor(
    private readonly cfg: TwilioConfig,
    private readonly fetchFn: FetchLike = fetch as unknown as FetchLike,
  ) {}

  async send(m: OutgoingMessage): Promise<void> {
    const wa = m.channel === 'whatsapp';
    const form = new URLSearchParams();
    form.set('To', wa ? `whatsapp:${m.to}` : m.to);
    if (!wa && this.cfg.from.startsWith('MG')) form.set('MessagingServiceSid', this.cfg.from);
    else form.set('From', wa ? `whatsapp:${this.cfg.from}` : this.cfg.from);
    if (wa && this.cfg.whatsappContentSid) {
      form.set('ContentSid', this.cfg.whatsappContentSid);
      form.set('ContentVariables', JSON.stringify(Object.fromEntries(m.templateVariables.map((v, i) => [String(i + 1), v]))));
    } else {
      form.set('Body', m.body);
    }

    const auth = Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString('base64');
    let res;
    try {
      res = await this.fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.cfg.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new Error(`Falha de rede ao chamar o provedor de mensagens: ${(e as Error).name}`);
    }
    if (res.ok) return;

    const detail = (await res.json().catch(() => ({}))) as { code?: number };
    const msg = `Provedor de mensagens recusou: HTTP ${res.status}${detail.code ? ` (código ${detail.code})` : ''}`;
    if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new UnrecoverableError(msg);
    throw new Error(msg);
  }
}

/** Desenvolvimento: só registra (sem o corpo do número completo). */
export function createMessenger(env: WorkerEnv, log: { info: (o: object, m?: string) => void }): Messenger | null {
  if (!env.messageChannel) return null;
  if (!env.twilio) {
    return {
      async send(m) {
        log.info({ to: m.to.replace(/\d(?=\d{4})/g, '*'), channel: m.channel, body: m.body }, 'mensagem (modo desenvolvimento, não enviada)');
      },
    };
  }
  return new TwilioMessenger(env.twilio);
}
