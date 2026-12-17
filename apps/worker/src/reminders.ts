import { hashConfirmationToken, newConfirmationToken, toE164BR, type MailJob, type MessageChannel, type MessageJob } from '@crmclinicas/types';

const HOUR = 3_600_000;
/** Lembrete sai quando faltam entre 2h e 24h para a consulta. */
export const REMIND_MAX_MS = 24 * HOUR;
export const REMIND_MIN_MS = 2 * HOUR;

export interface ReminderCandidate {
  id: string;
  clinicId: string;
  status: string;
  startsAt: Date;
  reminderSentAt: Date | null;
  patientName: string;
  patientEmail: string | null;
  patientPhone?: string | null;
  /** Autorização do paciente para SMS/WhatsApp. */
  messagingConsent?: boolean;
  professionalName: string;
  clinicName: string;
  timeZone: string;
}

/** Acesso a dados atrás de uma interface pequena: testável sem banco. */
export interface ReminderStore {
  findCandidates(from: Date, to: Date): Promise<ReminderCandidate[]>;
  /**
   * Marca como lembrado SE ainda não estava e grava o hash do token de confirmação.
   * Retorna true só para quem "ganhou".
   */
  claim(id: string, at: Date, confirmationTokenHash?: string): Promise<boolean>;
  /** Desfaz a marca quando o envio para a fila falhou, para tentar de novo na próxima varredura. */
  release(id: string): Promise<void>;
}

export interface ScanOptions {
  /** URL pública do web (ex.: https://app.exemplo.com). Sem ela, o lembrete sai sem link de confirmação. */
  webUrl?: string;
  /** Canal de mensagem curta ligado. Precisa vir junto de `enqueueMessage`. */
  messageChannel?: MessageChannel;
  enqueueMessage?: (job: MessageJob) => Promise<void>;
}

/** Celular do paciente, se ele autorizou mensagens e o número serve para SMS/WhatsApp. */
export function messageTarget(c: ReminderCandidate): string | null {
  return c.messagingConsent ? toE164BR(c.patientPhone) : null;
}

export function shouldRemind(c: ReminderCandidate, now: Date, opts: { messaging?: boolean } = {}): boolean {
  if (c.reminderSentAt) return false;
  if (c.status !== 'SCHEDULED' && c.status !== 'CONFIRMED') return false;
  const hasEmail = !!c.patientEmail && c.patientEmail.includes('@');
  if (!hasEmail && !(opts.messaging && messageTarget(c))) return false;
  const ms = c.startsAt.getTime() - now.getTime();
  return ms >= REMIND_MIN_MS && ms <= REMIND_MAX_MS;
}

export interface ScanResult {
  queued: number;
  skipped: number;
  failed: number;
}

export async function scanReminders(
  store: ReminderStore,
  enqueue: (job: MailJob) => Promise<void>,
  now: Date = new Date(),
  options: ScanOptions = {},
): Promise<ScanResult> {
  const from = new Date(now.getTime() + REMIND_MIN_MS);
  const to = new Date(now.getTime() + REMIND_MAX_MS);
  const candidates = await store.findCandidates(from, to);

  const result: ScanResult = { queued: 0, skipped: 0, failed: 0 };
  const channel = options.messageChannel && options.enqueueMessage ? options.messageChannel : null;
  for (const c of candidates) {
    if (!shouldRemind(c, now, { messaging: !!channel })) {
      result.skipped++;
      continue;
    }
    // Reivindicação atômica: com vários workers (ou varreduras sobrepostas),
    // só um deles consegue marcar o lembrete e enfileirar as mensagens.
    const token = options.webUrl ? newConfirmationToken(c.clinicId) : undefined;
    if (!(await store.claim(c.id, now, token ? hashConfirmationToken(token) : undefined))) {
      result.skipped++;
      continue;
    }
    const confirmUrl = token && options.webUrl ? `${options.webUrl.replace(/\/+$/, '')}/c/${token}` : undefined;
    const common = {
      patientName: c.patientName,
      clinicName: c.clinicName,
      professionalName: c.professionalName,
      startsAtIso: c.startsAt.toISOString(),
      timeZone: c.timeZone,
      ...(confirmUrl ? { confirmUrl } : {}),
    };

    // Cada canal que o paciente tem (e-mail; celular com autorização) recebe o lembrete uma vez.
    const sends: Promise<void>[] = [];
    if (c.patientEmail && c.patientEmail.includes('@')) {
      sends.push(enqueue({ kind: 'appointment-reminder', to: c.patientEmail, ...common }));
    }
    const phone = channel ? messageTarget(c) : null;
    if (channel && phone) {
      sends.push((options.enqueueMessage as (j: MessageJob) => Promise<void>)({ kind: 'appointment-reminder', to: phone, channel, ...common }));
    }
    const outcomes = await Promise.allSettled(sends);
    const ok = outcomes.filter((o) => o.status === 'fulfilled').length;
    if (ok === 0) {
      // nada saiu: devolve para a próxima varredura tentar de novo
      await store.release(c.id).catch(() => undefined);
      result.failed++;
    } else {
      // pelo menos um canal enfileirado: manter a marca evita duplicar o que já saiu
      result.queued++;
      if (ok < outcomes.length) result.failed++;
    }
  }
  return result;
}
