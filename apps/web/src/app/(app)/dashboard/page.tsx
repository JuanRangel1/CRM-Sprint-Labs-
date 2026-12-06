'use client';

import { useQuery } from '@tanstack/react-query';
import { BellRing, CalendarClock, CalendarPlus, ChevronDown, RotateCcw, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ReportsPanel } from '@/components/reports-panel';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/stat';
import { api, Paginated, Patient } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { fmtTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useDashboardData } from './data';
import { HeroCard } from './hero-card';
import { Load } from './load';
import { NextSteps } from './next-steps';
import { UpNext } from './up-next';
import { WeekChart } from './week-chart';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

function until(startsAt: string, endsAt: string, now: number) {
  const start = new Date(startsAt).getTime();
  if (now >= start && now < new Date(endsAt).getTime()) return 'em andamento';
  const min = Math.round((start - now) / 60_000);
  if (min <= 0) return 'agora';
  if (min < 60) return `em ${min} min`;
  const h = Math.floor(min / 60);
  return `em ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

export default function DashboardPage() {
  const can = useCan();
  const { data: me } = useMe();
  const [showReports, setShowReports] = useState(false);

  const canAppointments = can('appointments:read');
  const canPatients = can('patients:read');

  const d = useDashboardData(canAppointments);
  const loading = d.query.isPending;
  const patients = useQuery({
    queryKey: ['patients', 'count'],
    queryFn: () => api<Paginated<Patient>>('patients?pageSize=1'),
    enabled: canPatients,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {greeting()}, {me?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-muted first-letter:uppercase">
            {new Date(d.now).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('patients:create') && (
            <Button asChild variant="outline">
              <Link href="/patients">
                <UserPlus aria-hidden className="h-4 w-4" />
                Novo paciente
              </Link>
            </Button>
          )}
          {can('appointments:create') && (
            <Button asChild>
              <Link href="/agenda">
                <CalendarPlus aria-hidden className="h-4 w-4" />
                Novo agendamento
              </Link>
            </Button>
          )}
        </div>
      </div>

      {canAppointments && d.query.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-200 bg-red-50 px-5 py-4">
          <p className="text-sm font-medium text-red-800">Não foi possível carregar a agenda.</p>
          <Button variant="outline" size="sm" onClick={() => d.query.refetch()}>
            <RotateCcw aria-hidden className="h-3.5 w-3.5" />
            Tentar de novo
          </Button>
        </div>
      )}

      {canAppointments && !d.query.isError && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5 max-sm:[&>:last-child:nth-child(even)]:col-span-2">
            <div className="col-span-full min-w-0 xl:col-span-2">
              <HeroCard hero={d.hero} loading={loading} />
            </div>
            <StatCard
              label="Próxima consulta"
              value={d.next ? fmtTime(d.next.startsAt) : '—'}
              hint={d.next ? `${d.next.patient.name.split(' ')[0]} · ${until(d.next.startsAt, d.next.endsAt, d.now)}` : 'Sem consultas restantes hoje'}
              icon={CalendarClock}
              href="/agenda"
              loading={loading}
            />
            <StatCard
              label="A confirmar na semana"
              value={d.toConfirmWeek}
              hint={d.toConfirmWeek === 0 ? 'Tudo confirmado' : 'consultas ainda só agendadas'}
              icon={BellRing}
              tone={d.toConfirmWeek > 0 ? 'warning' : 'neutral'}
              href="/agenda"
              loading={loading}
            />
            {canPatients && (
              <StatCard
                label="Pacientes ativos"
                value={patients.data?.total ?? 0}
                hint="cadastrados na clínica"
                icon={Users}
                tone="neutral"
                href="/patients"
                loading={patients.isPending}
              />
            )}
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-5">
            <div className="min-w-0 lg:col-span-3">
              <WeekChart week={d.week} loading={loading} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <NextSteps
                waiting={d.waiting}
                overdue={d.overdue}
                todayToConfirm={d.todayToConfirm}
                tomorrowToConfirm={d.tomorrowToConfirm}
                loading={loading}
              />
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-5">
            <div className="min-w-0 lg:col-span-3">
              <UpNext remaining={d.remaining} tomorrow={d.tomorrowList} nextId={d.next?.id} loading={loading} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <Load rows={d.load} loading={loading} />
            </div>
          </div>
        </>
      )}

      {can('reports:read') && (
        <div className="pt-2">
          <button
            type="button"
            aria-expanded={showReports}
            aria-controls="relatorio"
            onClick={() => setShowReports((s) => !s)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-card border bg-card px-5 py-4 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-slate-50"
          >
            <span>
              <span className="block font-semibold">Relatório de atendimentos</span>
              <span className="block text-sm text-muted">Faltas, cancelamentos e novos pacientes por período</span>
            </span>
            <ChevronDown aria-hidden className={cn('h-5 w-5 shrink-0 text-muted transition-transform', showReports && 'rotate-180')} />
          </button>
          {showReports && (
            <div id="relatorio" className="mt-5">
              <ReportsPanel />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
