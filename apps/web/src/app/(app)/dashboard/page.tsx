'use client';

import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ReportsPanel } from '@/components/reports-panel';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api, Appointment, Paginated, Patient, STATUS_LABEL } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { addDays, fmtTime, fmtWeekday, startOfDay } from '@/lib/dates';

export default function DashboardPage() {
  const can = useCan();
  const { data: me } = useMe();
  const today = startOfDay(new Date());
  const weekEnd = addDays(today, 7);

  const canAppointments = can('appointments:read');
  const canPatients = can('patients:read');

  const week = useQuery({
    queryKey: ['appointments', 'week', today.toISOString()],
    queryFn: () => api<Appointment[]>(`appointments?from=${today.toISOString()}&to=${weekEnd.toISOString()}`),
    enabled: canAppointments,
  });
  const patients = useQuery({
    queryKey: ['patients', 'count'],
    queryFn: () => api<Paginated<Patient>>('patients?pageSize=1'),
    enabled: canPatients,
  });

  const all = week.data ?? [];
  const active = all.filter((a) => a.status !== 'CANCELED');
  const tomorrow = addDays(today, 1);
  const todays = active.filter((a) => new Date(a.startsAt) >= today && new Date(a.startsAt) < tomorrow);

  const chart = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i);
    const next = addDays(day, 1);
    return {
      dia: fmtWeekday(day),
      consultas: active.filter((a) => new Date(a.startsAt) >= day && new Date(a.startsAt) < next).length,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Olá, {me?.name.split(' ')[0]}</h1>
        <p className="text-sm text-muted">Resumo da sua clínica.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {canAppointments && <Stat label="Consultas hoje" value={todays.length} loading={week.isPending} />}
        {canAppointments && <Stat label="Próximos 7 dias" value={active.length} loading={week.isPending} />}
        {canPatients && <Stat label="Pacientes ativos" value={patients.data?.total ?? 0} loading={patients.isPending} />}
      </div>

      {canAppointments && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Consultas nos próximos 7 dias</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64" role="img" aria-label="Gráfico de consultas por dia nos próximos 7 dias">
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
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Hoje</CardTitle>
            </CardHeader>
            <CardContent>
              {todays.length === 0 ? (
                <p className="text-sm text-muted">Nenhuma consulta para hoje.</p>
              ) : (
                <ul className="space-y-3">
                  {todays.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.patient.name}</p>
                        <p className="truncate text-xs text-muted">
                          {fmtTime(a.startsAt)} · {a.professional.name}
                        </p>
                      </div>
                      <Badge tone={a.status === 'CONFIRMED' ? 'success' : 'neutral'}>{STATUS_LABEL[a.status]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {can('reports:read') && <ReportsPanel />}
    </div>
  );
}

function Stat({ label, value, loading }: { label: string; value: number; loading: boolean }) {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-1 text-3xl font-bold">{loading ? '–' : value}</p>
      </CardContent>
    </Card>
  );
}
