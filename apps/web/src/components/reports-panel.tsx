'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, Percent, UserPlus, UserX } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat';
import { Select } from '@/components/ui/form';
import { api, OverviewReport, STATUS_LABEL, AppointmentStatus } from '@/lib/api';
import { addDays, startOfDay } from '@/lib/dates';

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);

export function ReportsPanel() {
  const [days, setDays] = useState(30);
  const end = addDays(startOfDay(new Date()), 1);
  const start = addDays(end, -days);
  const report = useQuery({
    queryKey: ['reports', 'overview', days, start.toISOString()],
    queryFn: () => api<OverviewReport>(`reports/overview?from=${start.toISOString()}&to=${end.toISOString()}`),
  });
  const r = report.data;
  const chart = (r?.byDay ?? []).map((d) => ({ dia: d.date.slice(8) + '/' + d.date.slice(5, 7), consultas: d.count }));

  return (
    <section className="space-y-4" aria-label="Relatório do período">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Relatório de atendimentos</h2>
        <Select aria-label="Período do relatório" className="w-48" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Consultas no período" value={r ? r.total : '–'} icon={CalendarRange} loading={report.isPending} />
        <StatCard label="Taxa de faltas" value={r ? pct(r.noShowRate) : '–'} hint="faltas ÷ (concluídas + faltas)" icon={UserX} tone="warning" loading={report.isPending} />
        <StatCard label="Taxa de cancelamento" value={r ? pct(r.cancelRate) : '–'} icon={Percent} tone="neutral" loading={report.isPending} />
        <StatCard label="Novos pacientes" value={r ? r.newPatients : '–'} icon={UserPlus} tone="info" loading={report.isPending} />
      </div>

      {report.isError && (
        <p role="alert" className="rounded-card border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-800">
          Não foi possível carregar o relatório.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Consultas por dia</CardTitle>
          </CardHeader>
          <CardContent>
            {chart.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">Sem consultas no período.</p>
            ) : (
              <div className="h-56" role="img" aria-label="Gráfico de consultas por dia no período">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                    <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: 'var(--color-muted)' }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={28} />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="consultas" name="Consultas" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Por situação</CardTitle>
            </CardHeader>
            <CardContent>
              <Bars
                rows={Object.entries(r?.byStatus ?? {}).map(([k, n]) => ({ key: k, label: STATUS_LABEL[k as AppointmentStatus] ?? k, n }))}
                empty={!!r && r.total === 0}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Por profissional</CardTitle>
            </CardHeader>
            <CardContent>
              <Bars
                rows={(r?.byProfessional ?? []).map((p) => ({ key: p.professionalId, label: p.name, n: p.count }))}
                empty={!!r && r.byProfessional.length === 0}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

function Bars({ rows, empty }: { rows: { key: string; label: string; n: number }[]; empty: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (empty) return <p className="text-sm text-muted">Sem dados no período.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="tnum font-semibold">{r.n}</span>
          </div>
          <div aria-hidden className="mt-1.5 h-1.5 rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-primary/80" style={{ width: `${(r.n / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
