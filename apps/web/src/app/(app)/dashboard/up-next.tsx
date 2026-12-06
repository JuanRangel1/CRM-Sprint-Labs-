import Link from 'next/link';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Appointment, STATUS_LABEL } from '@/lib/api';
import { STATUS_INFO } from '@/lib/appointment-status';
import { fmtTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** Lista do que ainda vai acontecer hoje; sem nada, mostra o começo de amanhã. */
export function UpNext({
  remaining,
  tomorrow,
  nextId,
  loading,
}: {
  remaining: Appointment[];
  tomorrow: Appointment[];
  nextId?: string;
  loading: boolean;
}) {
  const showTomorrow = remaining.length === 0 && tomorrow.length > 0;
  const list = (showTomorrow ? tomorrow : remaining).slice(0, 6);
  const more = (showTomorrow ? tomorrow : remaining).length - list.length;
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{showTomorrow ? 'Amanhã' : 'Próximos atendimentos'}</CardTitle>
          <p className="mt-0.5 text-sm text-muted">
            {loading
              ? ' '
              : showTomorrow
                ? 'Nada mais por hoje. Veja como começa amanhã.'
                : remaining.length === 0
                  ? 'Nenhum atendimento restante hoje'
                  : `${remaining.length} ${remaining.length === 1 ? 'restante' : 'restantes'} hoje`}
          </p>
        </div>
        <Link href="/agenda" className="link-draw shrink-0 text-sm font-semibold text-primary">
          Abrir agenda
        </Link>
      </CardHeader>
      {loading ? (
        <div role="status" aria-label="Carregando" className="space-y-3 p-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">Nenhuma consulta agendada para hoje nem para amanhã.</p>
      ) : (
        <>
          <ul className="divide-y">
            {list.map((a) => {
              const info = STATUS_INFO[a.status];
              const Icon = info.icon;
              const isNext = a.id === nextId;
              return (
                <li key={a.id}>
                  <Link
                    href="/agenda"
                    className={cn('flex items-center gap-4 px-5 py-3 transition-colors hover:bg-slate-50', isNext && 'bg-teal-50/60 hover:bg-teal-50')}
                  >
                    <span className="tnum w-12 shrink-0 text-sm font-semibold text-slate-700">{fmtTime(a.startsAt)}</span>
                    <span
                      aria-hidden
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ background: a.professional.color ?? 'var(--color-primary)' }}
                    >
                      {initials(a.patient.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{a.patient.name}</span>
                        {isNext && !showTomorrow && (
                          <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Próxima</span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-muted">{a.reason ?? 'Consulta'}</span>
                    </span>
                    <span className="hidden min-w-0 max-w-[10rem] truncate text-sm text-slate-600 md:block">{a.professional.name}</span>
                    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', info.pill)}>
                      <Icon aria-hidden className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{STATUS_LABEL[a.status]}</span>
                      <span className="sr-only sm:hidden">{STATUS_LABEL[a.status]}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {more > 0 && <p className="border-t px-5 py-3 text-center text-xs text-muted">e mais {more} na agenda</p>}
        </>
      )}
    </Card>
  );
}
