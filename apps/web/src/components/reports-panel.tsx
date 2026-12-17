'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

      <div className="grid gap-4 sm:grid-cols-4">
        <Kpi label="Consultas no período" value={r ? String(r.total) : '–'} />
        <Kpi label="Taxa de faltas" value={r ? pct(r.noShowRate) : '–'} hint="faltas ÷ (concluídas + faltas)" />
        <Kpi label="Taxa de cancelamento" value={r ? pct(r.cancelRate) : '–'} />
        <Kpi label="Novos pacientes" value={r ? String(r.newPatients) : '–'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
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
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="dia" tickLine={false} fontSize={12} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={28} />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="consultas" name="Consultas" fill="#0d9488" radius={[4, 4, 0, 0]} />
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
              <ul className="space-y-1 text-sm">
                {Object.entries(r?.byStatus ?? {}).map(([s, n]) => (
                  <li key={s} className="flex justify-between">
                    <span>{STATUS_LABEL[s as AppointmentStatus] ?? s}</span>
                    <span className="font-medium">{n}</span>
                  </li>
                ))}
                {r && r.total === 0 && <li className="text-muted">—</li>}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Por profissional</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                {r?.byProfessional.map((p) => (
                  <li key={p.professionalId} className="flex justify-between">
                    <span>{p.name}</span>
                    <span className="font-medium">{p.count}</span>
                  </li>
                ))}
                {r && r.byProfessional.length === 0 && <li className="text-muted">—</li>}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-1 text-3xl font-bold">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </CardContent>
    </Card>
  );
}
