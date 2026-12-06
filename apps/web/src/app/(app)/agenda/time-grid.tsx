'use client';

import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Appointment } from '@/lib/api';
import { fmtTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { placeAppointments } from './placement';
import { isInactive, STATUS_INFO } from '@/lib/appointment-status';

export const HOUR_H = 72; // px por hora
const GUTTER = 56; // largura da coluna de horas

export interface GridColumn {
  key: string;
  title: string;
  subtitle?: string;
  /** Cor do profissional (barra lateral dos blocos). */
  color?: string | null;
  today?: boolean;
  /** Em colunas por dia, o nome do profissional aparece no bloco. */
  showProfessional?: boolean;
}

const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function TimeGrid({
  columns,
  byColumn,
  minCol,
  startHour,
  endHour,
  onSlot,
  onSelect,
  canCreate,
  scrollToMinute,
}: {
  columns: GridColumn[];
  minCol: number;
  byColumn: Record<string, Appointment[]>;
  startHour: number;
  endHour: number;
  onSlot: (columnKey: string, minute: number) => void;
  onSelect: (a: Appointment, trigger: HTMLElement) => void;
  canCreate: boolean;
  scrollToMinute: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());
  const [hover, setHover] = useState<{ col: string; minute: number } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const hours = useMemo(() => Array.from({ length: endHour - startHour }, (_, i) => startHour + i), [startHour, endHour]);
  const height = hours.length * HOUR_H;
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const placed = useMemo(
    () => Object.fromEntries(columns.map((c) => [c.key, placeAppointments(byColumn[c.key] ?? [])])),
    [columns, byColumn],
  );

  // Ao trocar de dia/visão, leva o olhar ao primeiro compromisso (ou à hora atual).
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = Math.max(0, ((scrollToMinute - startHour * 60) / 60) * HOUR_H - 48);
  }, [scrollToMinute, startHour, columns.length]);

  const lines = `repeating-linear-gradient(to bottom, var(--color-border) 0, var(--color-border) 1px, transparent 1px, transparent ${HOUR_H}px), repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_H / 2}px, rgb(226 232 240 / 0.55) ${HOUR_H / 2}px, rgb(226 232 240 / 0.55) ${HOUR_H / 2 + 1}px, transparent ${HOUR_H / 2 + 1}px, transparent ${HOUR_H}px)`;

  return (
    <div
      ref={scroller}
      className="relative max-h-[calc(100vh-15rem)] min-h-[24rem] overflow-auto rounded-card border bg-card shadow-[var(--shadow-card)]"
    >
      <div style={{ minWidth: GUTTER + columns.length * minCol }}>
        {/* Cabeçalho das colunas: fica visível ao rolar */}
        <div className="sticky top-0 z-20 flex border-b bg-card/95 backdrop-blur">
          <div style={{ width: GUTTER }} className="shrink-0" />
          {columns.map((c) => (
            <div key={c.key} className="min-w-0 flex-1 border-l px-3 py-2.5" style={{ minWidth: minCol }}>
              <div className="flex items-center gap-2">
                {c.color && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />}
                <p className={cn('truncate text-sm font-semibold', c.today && 'text-primary-hover')}>{c.title}</p>
              </div>
              {c.subtitle && <p className="mt-0.5 truncate text-xs text-muted">{c.subtitle}</p>}
            </div>
          ))}
        </div>

        <div className="relative flex" style={{ height }}>
          {/* Horas */}
          <div style={{ width: GUTTER }} className="relative shrink-0">
            {hours.map((h, i) => (
              <span
                key={h}
                className="tnum absolute right-2 -translate-y-1/2 text-[11px] font-medium text-muted"
                style={{ top: i * HOUR_H, display: i === 0 ? 'none' : undefined }}
              >
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>

          {columns.map((c) => (
            <div
              key={c.key}
              data-column={c.key}
              className={cn('relative min-w-0 flex-1 border-l', c.today && 'bg-teal-50/30', canCreate && 'cursor-cell')}
              style={{ minWidth: minCol, backgroundImage: lines }}
              onMouseMove={(e) => {
                if (!canCreate || e.target !== e.currentTarget) return setHover(null);
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                setHover({ col: c.key, minute: startHour * 60 + Math.floor(y / HOUR_H / 0.25) * 15 });
              }}
              onMouseLeave={() => setHover(null)}
              onClick={(e) => {
                if (!canCreate || e.target !== e.currentTarget) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                onSlot(c.key, startHour * 60 + Math.floor(y / HOUR_H / 0.25) * 15);
              }}
            >
              {canCreate && hover?.col === c.key && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-1 flex items-center gap-1.5 rounded-md border border-dashed border-primary/50 bg-teal-50/70 px-2 text-xs font-medium text-primary-hover"
                  style={{ top: ((hover.minute - startHour * 60) / 60) * HOUR_H, height: HOUR_H / 2 - 2 }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="tnum">{hh(hover.minute)}</span>
                </div>
              )}

              {placed[c.key].map((p) => {
                const info = STATUS_INFO[p.appt.status];
                const Icon = info.icon;
                const top = ((p.start - startHour * 60) / 60) * HOUR_H;
                const h = Math.max(((p.end - p.start) / 60) * HOUR_H - 2, 18);
                const inactive = isInactive(p.appt.status);
                const accent = p.appt.professional.color ?? 'var(--color-primary)';
                return (
                  <button
                    key={p.appt.id}
                    type="button"
                    onClick={(e) => onSelect(p.appt, e.currentTarget)}
                    aria-label={`${fmtTime(p.appt.startsAt)} ${p.appt.patient.name}, ${p.appt.professional.name}: ${STATUS_LABEL_PT[p.appt.status]}`}
                    className={cn(
                      'absolute cursor-pointer overflow-hidden rounded-md border border-slate-200 border-l-[4px] px-2 py-1 text-left shadow-sm transition-[transform,box-shadow] hover:z-10 hover:-translate-y-px hover:shadow-md',
                      info.block,
                      inactive && 'opacity-75',
                    )}
                    style={{
                      top,
                      height: h,
                      left: `calc(${(p.lane / p.lanes) * 100}% + 3px)`,
                      width: `calc(${100 / p.lanes}% - 6px)`,
                      borderLeftColor: accent,
                    }}
                  >
                    <span className="flex items-start justify-between gap-1">
                      <span className={cn('truncate text-[13px] font-semibold leading-tight', inactive && 'line-through')}>
                        {p.appt.patient.name}
                      </span>
                      <Icon aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 opacity-80" />
                    </span>
                    {h >= 40 && (
                      <span className="tnum mt-0.5 block truncate text-[11px] opacity-80">
                        {fmtTime(p.appt.startsAt)}–{fmtTime(p.appt.endsAt)}
                        {c.showProfessional ? ` · ${p.appt.professional.name.split(' ')[0]}` : ''}
                      </span>
                    )}
                    {h >= 68 && p.appt.reason && <span className="mt-0.5 block truncate text-[11px] opacity-70">{p.appt.reason}</span>}
                  </button>
                );
              })}

              {c.today && nowMinute >= startHour * 60 && nowMinute <= endHour * 60 && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-10 h-px bg-red-500"
                  style={{ top: ((nowMinute - startHour * 60) / 60) * HOUR_H }}
                >
                  <span className="absolute -left-1 -top-[3px] h-[7px] w-[7px] rounded-full bg-red-500" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const STATUS_LABEL_PT: Record<Appointment['status'], string> = {
  SCHEDULED: 'agendada',
  CONFIRMED: 'confirmada',
  CHECKED_IN: 'paciente chegou',
  IN_PROGRESS: 'em atendimento',
  COMPLETED: 'concluída',
  CANCELED: 'cancelada',
  NO_SHOW: 'faltou',
};
