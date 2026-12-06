export interface ApptRow {
  startsAt: Date;
  status: string;
  professionalId: string;
}

export interface Overview {
  total: number;
  byStatus: Record<string, number>;
  byDay: { date: string; count: number }[];
  byProfessional: { professionalId: string; count: number }[];
  /** Faltas / (concluídas + faltas); null quando não há base. */
  noShowRate: number | null;
  /** Canceladas / total; null quando não há consultas. */
  cancelRate: number | null;
}

/** Dia no fuso informado (YYYY-MM-DD). */
export function dayKey(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Canceladas entram só em byStatus/cancelRate; byDay e byProfessional contam atendimentos válidos. */
export function summarizeAppointments(rows: ApptRow[], timeZone: string): Overview {
  const byStatus: Record<string, number> = {};
  const days = new Map<string, number>();
  const pros = new Map<string, number>();
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    if (r.status === 'CANCELED') continue;
    const k = dayKey(r.startsAt, timeZone);
    days.set(k, (days.get(k) ?? 0) + 1);
    pros.set(r.professionalId, (pros.get(r.professionalId) ?? 0) + 1);
  }
  const done = (byStatus.COMPLETED ?? 0) + (byStatus.NO_SHOW ?? 0);
  return {
    total: rows.length,
    byStatus,
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count })),
    byProfessional: [...pros.entries()].map(([professionalId, count]) => ({ professionalId, count })).sort((a, b) => b.count - a.count),
    noShowRate: done ? (byStatus.NO_SHOW ?? 0) / done : null,
    cancelRate: rows.length ? (byStatus.CANCELED ?? 0) / rows.length : null,
  };
}
