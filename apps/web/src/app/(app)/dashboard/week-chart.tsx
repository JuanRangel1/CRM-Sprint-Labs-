'use client';

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { DayPoint } from './data';

/** Movimento da semana atual contra a anterior. Dias futuros mostram o que já está agendado. */
export function WeekChart({ week, loading }: { week: DayPoint[]; loading: boolean }) {
  const sum = (k: 'atual' | 'anterior') => week.reduce((s, d) => s + d[k], 0);
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Consultas da semana</CardTitle>
          <p className="mt-0.5 text-sm text-muted">Esta semana contra a anterior</p>
        </div>
        <ul className="flex items-center gap-4 text-xs text-muted">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded bg-primary" />
            Esta semana · <span className="tnum font-semibold text-foreground">{loading ? '–' : sum('atual')}</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-slate-300" />
            Anterior · <span className="tnum font-semibold text-foreground">{loading ? '–' : sum('anterior')}</span>
          </li>
        </ul>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-60 w-full" />
        ) : (
          <>
            <div className="h-60" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={week} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="wk-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0d9488" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#0d9488" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                  <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: 'var(--color-muted)' }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={40} tick={{ fill: 'var(--color-muted)' }} />
                  <Tooltip
                    cursor={{ stroke: '#cbd5e1', strokeDasharray: '3 3' }}
                    labelFormatter={(_l, p) => (p?.[0]?.payload?.data as string) ?? ''}
                    contentStyle={{ borderRadius: 10, border: '1px solid var(--color-border)', fontSize: 12, boxShadow: '0 4px 12px rgb(15 23 42 / 0.08)' }}
                  />
                  <Area type="monotone" dataKey="anterior" name="Semana anterior" stroke="#cbd5e1" strokeWidth={2} strokeDasharray="5 4" fill="none" dot={false} isAnimationActive={false} />
                  <Area type="monotone" dataKey="atual" name="Esta semana" stroke="#0d9488" strokeWidth={2.5} fill="url(#wk-fill)" dot={{ r: 3.5, fill: '#fff', stroke: '#0d9488', strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="sr-only">
            <table>
              <caption>Consultas por dia: esta semana e a anterior</caption>
              <thead>
                <tr>
                  <th scope="col">Dia</th>
                  <th scope="col">Esta semana</th>
                  <th scope="col">Semana anterior</th>
                </tr>
              </thead>
              <tbody>
                {week.map((d) => (
                  <tr key={d.data}>
                    <th scope="row">{d.data}</th>
                    <td>{d.atual}</td>
                    <td>{d.anterior}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
