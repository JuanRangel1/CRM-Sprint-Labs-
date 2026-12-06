import type { MailJob, StockExpiryLine } from '@crmclinicas/types';

export const STOCK_WINDOW_DAYS = 30;
export const STOCK_LINES_MAX = 20;

export interface StockClinic {
  id: string;
  name: string;
  timeZone: string;
  /** yyyy-mm-dd do último aviso, ou null. */
  lastSentOn: string | null;
}

export interface StockLot extends StockExpiryLine {
  /** Itens ativos apenas (filtrado pelo store). */
}

/** Acesso a dados atrás de uma interface pequena: testável sem banco. */
export interface StockExpiryStore {
  /** Clínicas ativas com ao menos um lote com saldo vencido ou vencendo até `untilDate` (yyyy-mm-dd, folga do fuso incluída). */
  findClinics(untilDate: string): Promise<StockClinic[]>;
  /** Marca o dia como enviado SE ainda não estava. true só para quem "ganhou". */
  claim(clinicId: string, today: string): Promise<boolean>;
  /** Devolve a marca anterior quando o enfileiramento falhou. */
  release(clinicId: string, today: string, previous: string | null): Promise<void>;
  /** Lotes com saldo vencidos ou que vencem até `untilDate`, do mais antigo ao mais novo. */
  findLots(clinicId: string, untilDate: string): Promise<StockLot[]>;
  /** E-mails de quem gerencia o estoque: usuários ativos OWNER, ADMIN e MANAGER que não desligaram o aviso. */
  findRecipients(clinicId: string): Promise<string[]>;
}

export interface StockScanOptions {
  /** Hora local (0–23) a partir da qual o aviso do dia pode sair. */
  sendHour?: number;
  windowDays?: number;
  webUrl?: string;
}

export interface StockScanResult {
  clinics: number;
  queued: number;
  skipped: number;
  failed: number;
}

/** Data (yyyy-mm-dd) e hora local no fuso. */
export function localDateHour(now: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

export function addDaysISO(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Um aviso por clínica por dia, depois de `sendHour` no horário LOCAL da clínica. A reivindicação é
 * atômica (várias instâncias do worker não duplicam) e é desfeita se a fila falhar, para tentar na
 * próxima varredura. Vencido = validade anterior a hoje (no dia da validade ainda pode ser usado).
 */
export async function scanStockExpiry(
  store: StockExpiryStore,
  enqueue: (job: MailJob) => Promise<void>,
  now: Date = new Date(),
  options: StockScanOptions = {},
): Promise<StockScanResult> {
  const sendHour = options.sendHour ?? 7;
  const windowDays = options.windowDays ?? STOCK_WINDOW_DAYS;
  const result: StockScanResult = { clinics: 0, queued: 0, skipped: 0, failed: 0 };

  // +1 dia de folga: fusos à frente do UTC já estão no dia seguinte
  const candidates = await store.findClinics(addDaysISO(now.toISOString().slice(0, 10), windowDays + 1));
  for (const clinic of candidates) {
    result.clinics++;
    const { date: today, hour } = localDateHour(now, clinic.timeZone);
    if (hour < sendHour || clinic.lastSentOn === today) {
      result.skipped++;
      continue;
    }
    if (!(await store.claim(clinic.id, today))) {
      result.skipped++;
      continue;
    }
    try {
      const until = addDaysISO(today, windowDays);
      const [lots, recipients] = await Promise.all([store.findLots(clinic.id, until), store.findRecipients(clinic.id)]);
      const expired = lots.filter((l) => l.expiresAt < today);
      const expiring = lots.filter((l) => l.expiresAt >= today);
      if (!lots.length || !recipients.length) {
        result.skipped++; // nada a avisar ou ninguém para avisar: o dia fica marcado de propósito
        continue;
      }
      const base = {
        kind: 'stock-expiry' as const,
        clinicName: clinic.name,
        expired: expired.slice(0, STOCK_LINES_MAX),
        expiring: expiring.slice(0, STOCK_LINES_MAX),
        expiredTotal: expired.length,
        expiringTotal: expiring.length,
        windowDays,
        ...(options.webUrl ? { stockUrl: `${options.webUrl.replace(/\/+$/, '')}/stock` } : {}),
      };
      for (const to of recipients) await enqueue({ ...base, to });
      result.queued += recipients.length;
    } catch {
      await store.release(clinic.id, today, clinic.lastSentOn).catch(() => undefined);
      result.failed++;
    }
  }
  return result;
}
