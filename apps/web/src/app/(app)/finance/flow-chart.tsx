'use client';

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { FinanceSummary } from '@/lib/api';
import { formatCents } from '@/lib/money';

const compact = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k`.replace('.', ',') : String(v));

/** Entradas e saídas por dia de vencimento. */
export function FlowChart({ daily, loading }: { daily: FinanceSummary['daily']; loading: boolean }) {
  const data = daily.map((d) => ({
    dia: d.date.slice(8),
    data: new Date(`${d.date}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }),
    Receitas: d.incomeCents / 100,
    Despesas: d.expenseCents / 100,
  }));
  return (
    <Card className="h-full">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Movimento do mês</CardTitle>
          <p className="mt-0.5 text-sm text-muted">Entradas e saídas por dia de vencimento</p>
        </div>
        <ul className="flex items-center gap-4 text-xs text-muted">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded bg-teal-600" />
            Receitas
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded bg-rose-500" />
            Despesas
          </li>
        </ul>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-60 w-full" />
        ) : data.length === 0 ? (
          <p className="flex h-60 items-center justify-center text-sm text-muted">Sem lançamentos neste mês.</p>
        ) : (
          <>
            <div className="h-60" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 12, right: 12, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fin-in" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0d9488" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#0d9488" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="fin-out" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.18} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                  <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: 'var(--color-muted)' }} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} tickFormatter={compact} tick={{ fill: 'var(--color-muted)' }} />
                  <Tooltip
                    cursor={{ stroke: '#cbd5e1', strokeDasharray: '3 3' }}
                    labelFormatter={(_l, p) => (p?.[0]?.payload?.data as string) ?? ''}
                    formatter={(v) => formatCents(Math.round(Number(v) * 100))}
                    contentStyle={{ borderRadius: 10, border: '1px solid var(--color-border)', fontSize: 12, boxShadow: '0 4px 12px rgb(15 23 42 / 0.08)' }}
                  />
                  <Area type="monotone" dataKey="Despesas" stroke="#f43f5e" strokeWidth={2} fill="url(#fin-out)" dot={false} isAnimationActive={false} />
                  <Area type="monotone" dataKey="Receitas" stroke="#0d9488" strokeWidth={2.5} fill="url(#fin-in)" dot={{ r: 3, fill: '#fff', stroke: '#0d9488', strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="sr-only">
              <table>
                <caption>Receitas e despesas por dia do mês</caption>
                <thead>
                  <tr>
                    <th scope="col">Dia</th>
                    <th scope="col">Receitas</th>
                    <th scope="col">Despesas</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.dia}>
                      <th scope="row">{d.data}</th>
                      <td>{formatCents(Math.round(d.Receitas * 100))}</td>
                      <td>{formatCents(Math.round(d.Despesas * 100))}</td>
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
