'use client';

import { Cell, Pie, PieChart } from 'recharts';
import { BrandMark } from '@/components/brand';
import { Skeleton } from '@/components/ui/skeleton';

interface Hero {
  total: number;
  done: number;
  inClinic: number;
  upcoming: number;
  noShow: number;
}

/** Cartão de destaque: o dia em números e a taxa de conclusão. */
export function HeroCard({ hero, loading }: { hero: Hero; loading: boolean }) {
  const pct = hero.total === 0 ? 0 : Math.round((hero.done / hero.total) * 100);
  const legend = [
    { label: 'Concluídas', n: hero.done, color: '#ffffff' },
    { label: 'Na clínica', n: hero.inClinic, color: '#5eead4' },
    { label: 'A atender', n: hero.upcoming, color: 'rgb(255 255 255 / 0.28)' },
    { label: 'Faltas', n: hero.noShow, color: '#fbbf24' },
  ];
  const data = hero.total === 0 ? [{ label: 'vazio', n: 1, color: 'rgb(255 255 255 / 0.15)' }] : legend.filter((l) => l.n > 0);

  return (
    <section
      aria-label="Resumo de hoje"
      className="relative overflow-hidden rounded-card bg-gradient-to-br from-teal-900 via-teal-800 to-teal-600 p-5 text-white shadow-[var(--shadow-card)] sm:p-6"
    >
      <BrandMark className="pointer-events-none absolute -bottom-10 -right-8 h-52 w-52 text-black opacity-[0.16]" />
      <div className="relative flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-teal-100">Consultas de hoje</p>
          {loading ? (
            <Skeleton className="mt-3 h-12 w-20 bg-white/20" />
          ) : (
            <p className="tnum mt-1 flex items-baseline gap-2">
              <span className="text-5xl font-bold tracking-tight">{hero.total}</span>
              <span className="text-sm text-teal-100">{hero.total === 1 ? 'agendada' : 'agendadas'}</span>
            </p>
          )}
          <ul className="mt-4 grid gap-y-1.5 text-xs text-teal-50 min-[420px]:grid-cols-2 min-[420px]:gap-x-5">
            {legend.map((l) => (
              <li key={l.label} className="flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: l.color }} />
                <span className="tnum font-semibold">{loading ? '–' : l.n}</span>
                <span className="text-teal-100">{l.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative h-28 w-28 shrink-0 sm:h-36 sm:w-36" role="img" aria-label={`${pct}% das consultas de hoje concluídas`}>
          <PieChart width={144} height={144} className="!h-full !w-full">
            <Pie data={data} dataKey="n" startAngle={90} endAngle={-270} innerRadius="74%" outerRadius="100%" paddingAngle={data.length > 1 ? 3 : 0} stroke="none" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.label} fill={d.color} />
              ))}
            </Pie>
          </PieChart>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="tnum text-2xl font-bold leading-none">{loading ? '–' : `${pct}%`}</span>
            <span className="mt-1 text-[11px] text-teal-100">concluído</span>
          </div>
        </div>
      </div>
    </section>
  );
}
