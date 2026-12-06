/**
 * Contrato entre a API (produtora) e o worker (consumidor).
 * Um único lugar define nomes de filas, formato dos jobs e política de retry.
 */

import { existsSync } from 'fs';
import { resolve } from 'path';

/**
 * Carrega o .env da raiz do monorepo (ou da pasta atual) sem dependências.
 * Variáveis já definidas no ambiente (Docker, CI, produção) têm prioridade.
 */
export function loadEnvFiles(): void {
  for (const path of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (!existsSync(path)) continue;
    try {
      process.loadEnvFile(path);
    } catch {
      // arquivo ilegível: segue com o ambiente atual
    }
  }
}

/**
 * Separa a DATABASE_URL do Prisma em partes que o driver `pg` entende: o
 * parâmetro `?schema=` é do Prisma (o `pg` não o conhece) e vira opção do adapter.
 */
export function parseDatabaseUrl(url: string | undefined): { connectionString: string; schema?: string } {
  if (!url) throw new Error('DATABASE_URL é obrigatória');
  const u = new URL(url);
  if (u.protocol !== 'postgresql:' && u.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL deve começar com postgresql://');
  }
  const schema = u.searchParams.get('schema') ?? undefined;
  u.searchParams.delete('schema');
  return { connectionString: u.toString(), schema };
}

export const MAIL_QUEUE = 'mail';
export const REMINDER_QUEUE = 'reminders';
export const MESSAGE_QUEUE = 'messages';
export const REMINDER_SCAN_JOB = 'scan-appointments';

export type MailJob =
  | { kind: 'password-reset'; to: string; link: string }
  | { kind: 'user-invite'; to: string; link: string; clinicName: string }
  | {
      kind: 'appointment-reminder';
      to: string;
      patientName: string;
      clinicName: string;
      professionalName: string;
      startsAtIso: string;
      timeZone: string;
      /** Link público para o paciente confirmar ou cancelar (opcional). */
      confirmUrl?: string;
    }
  | {
      /** Aviso diário à gestão: lotes do estoque vencidos ou perto de vencer (sem dados de pacientes). */
      kind: 'stock-expiry';
      to: string;
      clinicName: string;
      /** Até 20 de cada; os totais dizem quantos existem de fato. */
      expired: StockExpiryLine[];
      expiring: StockExpiryLine[];
      expiredTotal: number;
      expiringTotal: number;
      windowDays: number;
      /** Link para a tela de estoque (opcional). */
      stockUrl?: string;
    };

export interface StockExpiryLine {
  itemName: string;
  lotCode: string;
  quantity: number;
  unit: string;
  /** yyyy-mm-dd */
  expiresAt: string;
}

export type MailJobKind = MailJob['kind'];

/** Valida o payload vindo do Redis antes de usá-lo (o worker nunca confia cegamente na fila). */
export function isMailJob(value: unknown): value is MailJob {
  if (!value || typeof value !== 'object') return false;
  const j = value as Record<string, unknown>;
  const str = (k: string) => typeof j[k] === 'string' && (j[k] as string).length > 0;
  if (!str('to') || !(j.to as string).includes('@')) return false;
  switch (j.kind) {
    case 'password-reset':
      return str('link');
    case 'user-invite':
      return str('link') && str('clinicName');
    case 'appointment-reminder':
      return str('patientName') && str('clinicName') && str('professionalName') && str('startsAtIso') && str('timeZone');
    case 'stock-expiry': {
      const lines = (v: unknown) =>
        Array.isArray(v) &&
        v.length <= 50 &&
        v.every(
          (l) =>
            l &&
            typeof l.itemName === 'string' &&
            typeof l.lotCode === 'string' &&
            typeof l.unit === 'string' &&
            Number.isInteger(l.quantity) &&
            typeof l.expiresAt === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(l.expiresAt),
        );
      return str('clinicName') && lines(j.expired) && lines(j.expiring) && Number.isInteger(j.expiredTotal) && Number.isInteger(j.expiringTotal) && Number.isInteger(j.windowDays);
    }
    default:
      return false;
  }
}

/**
 * Política de entrega: 5 tentativas com backoff exponencial (10s, 20s, 40s…).
 * Jobs concluídos são removidos na hora porque o payload pode conter links
 * com token; os que falharam ficam 24h para diagnóstico (os tokens expiram antes).
 */
export const MAIL_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 10_000 },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 3600 },
};

export interface RedisConnectionOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
}

/** redis://[user:pass@]host:port[/db] ou rediss:// (TLS) → opções do ioredis. */
export function redisConnectionFromUrl(url: string): RedisConnectionOptions {
  const u = new URL(url);
  if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') {
    throw new Error('REDIS_URL deve começar com redis:// ou rediss://');
  }
  const db = u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : undefined;
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: Number.isInteger(db) ? db : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
  };
}

// ---------------------------------------------------------------------------
// Token de confirmação de consulta (link enviado ao paciente)
import { createHash, randomBytes } from 'node:crypto';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CONFIRM_TOKEN_RE = new RegExp(`^(${UUID})\\.([A-Za-z0-9_-]{43})$`);

/** `<clinicId>.<32 bytes aleatórios em base64url>`. O clinicId só serve para abrir o contexto de RLS. */
export function newConfirmationToken(clinicId: string): string {
  return `${clinicId}.${randomBytes(32).toString('base64url')}`;
}

export function hashConfirmationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Valida o formato e extrai a clínica; devolve null para qualquer coisa fora do padrão. */
export function parseConfirmationToken(token: string): { clinicId: string } | null {
  const m = CONFIRM_TOKEN_RE.exec(token);
  return m ? { clinicId: m[1] } : null;
}


// ---------------------------------------------------------------------------
// Mensagens curtas (SMS / WhatsApp)
// ---------------------------------------------------------------------------
export type MessageChannel = 'sms' | 'whatsapp';

export interface MessageJob {
  kind: 'appointment-reminder';
  /** Celular em E.164 (+5511999998888). */
  to: string;
  channel: MessageChannel;
  patientName: string;
  clinicName: string;
  professionalName: string;
  startsAtIso: string;
  timeZone: string;
  confirmUrl?: string;
}

/**
 * Celular brasileiro → E.164 (+55DDNXXXXXXXX), ou null se não servir para SMS/WhatsApp.
 * Aceita máscara, +55 e 0055. Só celular: DDD 11–99 e número de 9 dígitos começando em 9;
 * fixo e número sem o 9 inicial são recusados (não receberiam, e adivinhar o dígito seria erro).
 */
export function toE164BR(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0055')) digits = digits.slice(2);
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  if (digits.length !== 11) return null;
  const ddd = digits.slice(0, 2);
  if (ddd[0] === '0' || ddd[1] === '0') return null;
  if (digits[2] !== '9') return null;
  return `+55${digits}`;
}

export function isMessageJob(value: unknown): value is MessageJob {
  if (!value || typeof value !== 'object') return false;
  const j = value as Record<string, unknown>;
  const str = (k: string) => typeof j[k] === 'string' && (j[k] as string).length > 0;
  return (
    j.kind === 'appointment-reminder' &&
    typeof j.to === 'string' &&
    /^\+\d{10,15}$/.test(j.to) &&
    (j.channel === 'sms' || j.channel === 'whatsapp') &&
    str('patientName') &&
    str('clinicName') &&
    str('professionalName') &&
    str('startsAtIso') &&
    str('timeZone')
  );
}
