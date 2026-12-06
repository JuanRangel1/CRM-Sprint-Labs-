import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface Row {
  id: string;
  name: string;
  specialty: string;
  color: string | null;
  n: number;
  minutes: number;
}

const hours = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h === 0 ? `${r} min` : r === 0 ? `${h} h` : `${h} h ${r} min`;
};

/** Tempo agendado hoje por profissional; a barra compara com quem tem a agenda mais cheia. */
export function Load({ rows, loading }: { rows: Row[]; loading: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.minutes));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Agenda dos profissionais hoje</CardTitle>
        <p className="text-sm text-muted">Tempo agendado por profissional</p>
      </CardHeader>
      {loading ? (
        <div role="status" aria-label="Carregando" className="space-y-4 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">Nenhum profissional com consulta hoje.</p>
      ) : (
        <ul className="space-y-4 p-5">
          {rows.map((r) => (
            <li key={r.id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{r.name}</span> <span className="text-xs text-muted">{r.specialty}</span>
                </span>
                <span className="tnum shrink-0 text-xs text-muted">
                  {r.n} {r.n === 1 ? 'consulta' : 'consultas'} · <span className="font-semibold text-foreground">{hours(r.minutes)}</span>
                </span>
              </div>
              <div aria-hidden className="mt-2 h-2 rounded-full bg-slate-100">
                <div className="h-full rounded-full" style={{ width: `${(r.minutes / max) * 100}%`, background: r.color ?? 'var(--color-primary)' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
