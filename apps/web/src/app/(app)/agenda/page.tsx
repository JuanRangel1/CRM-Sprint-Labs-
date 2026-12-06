'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { api, Appointment, AppointmentStatus, Professional, STATUS_LABEL } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { addDays, fromDateInput, startOfDay, toDateInput } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { AppointmentDialog } from './appointment-dialog';
import { minutesOfDay } from './placement';
import { NewAppointmentDialog, NewDefaults } from './new-appointment-dialog';
import { isInactive } from '@/lib/appointment-status';
import { GridColumn, TimeGrid } from './time-grid';

type View = 'day' | 'week';

const monday = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default function AgendaPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>('day');
  const [date, setDate] = useState(toDateInput(new Date()));
  const [professionalId, setProfessionalId] = useState('');
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [creating, setCreating] = useState<NewDefaults | null>(null);
  const { notify: showToast } = useToast();

  const day = startOfDay(fromDateInput(date));
  const rangeStart = view === 'week' ? monday(day) : day;
  const rangeEnd = addDays(rangeStart, view === 'week' ? 7 : 1);
  const todayKey = toDateInput(new Date());

  const professionals = useQuery({
    queryKey: ['professionals'],
    queryFn: () => api<Professional[]>('professionals'),
    enabled: can('professionals:read'),
  });
  const appointments = useQuery({
    queryKey: ['appointments', { from: toDateInput(rangeStart), view, professionalId }],
    queryFn: () =>
      api<Appointment[]>(
        `appointments?from=${rangeStart.toISOString()}&to=${rangeEnd.toISOString()}${professionalId ? `&professionalId=${professionalId}` : ''}`,
      ),
  });

  const notify = (message: string, undo?: () => void) => showToast(message, undo && { label: 'Desfazer', run: undo });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus; previous: AppointmentStatus; name: string }) =>
      api(`appointments/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      setSelected(null);
      notify(`${v.name}: ${STATUS_LABEL[v.status].toLowerCase()}.`, () =>
        setStatus.mutate({ id: v.id, status: v.previous, previous: v.status, name: v.name }),
      );
    },
    onError: (e) => notify(e instanceof Error ? e.message : 'Não foi possível alterar o status.'),
  });

  const list = useMemo(() => appointments.data ?? [], [appointments.data]);
  const profs = useMemo(() => professionals.data ?? [], [professionals.data]);

  // Colunas: no dia, uma por profissional; na semana, uma por dia.
  const { columns, byColumn } = useMemo(() => {
    const by: Record<string, Appointment[]> = {};
    let cols: GridColumn[];
    if (view === 'day') {
      const seen = new Map<string, Professional>();
      for (const p of profs) if (!professionalId || p.id === professionalId) seen.set(p.id, p);
      for (const a of list) if (!seen.has(a.professional.id)) seen.set(a.professional.id, a.professional);
      cols = [...seen.values()].map((p) => ({
        key: p.id,
        title: p.name,
        subtitle: p.specialty,
        color: p.color ?? 'var(--color-primary)',
      }));
      if (cols.length === 0) cols = [{ key: '_', title: 'Agenda' }];
      for (const a of list) (by[seen.has(a.professional.id) ? a.professional.id : '_'] ??= []).push(a);
    } else {
      cols = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(rangeStart, i);
        const key = toDateInput(d);
        return {
          key,
          title: d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
          subtitle: d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', ''),
          today: key === todayKey,
          showProfessional: true,
        };
      });
      for (const a of list) (by[toDateInput(new Date(a.startsAt))] ??= []).push(a);
    }
    if (view === 'day') cols = cols.map((c) => ({ ...c, today: date === todayKey }));
    return { columns: cols, byColumn: by };
  }, [view, profs, list, professionalId, rangeStart, todayKey, date]);

  // Faixa de horas: 07–19h por padrão, ampliada se houver consulta fora dela.
  const { startHour, endHour, firstMinute } = useMemo(() => {
    let lo = 7 * 60;
    let hi = 19 * 60;
    let first = Infinity;
    for (const a of list) {
      const s = minutesOfDay(a.startsAt);
      lo = Math.min(lo, s);
      hi = Math.max(hi, minutesOfDay(a.endsAt));
      first = Math.min(first, s);
    }
    const now = new Date();
    const fallback = Math.max(now.getHours() * 60 - 60, 7 * 60);
    return {
      startHour: Math.floor(lo / 60),
      endHour: Math.min(24, Math.ceil(hi / 60)),
      firstMinute: Number.isFinite(first) ? first : date === todayKey ? fallback : 8 * 60,
    };
  }, [list, date, todayKey]);

  const active = list.filter((a) => !isInactive(a.status));
  const confirmed = active.filter((a) => a.status !== 'SCHEDULED').length;

  const step = view === 'week' ? 7 : 1;
  const title =
    view === 'week'
      ? `${rangeStart.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${addDays(rangeStart, 6).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`
      : day.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  const isCurrent = view === 'week' ? toDateInput(monday(new Date())) === toDateInput(rangeStart) : date === todayKey;

  function openNew(d: Partial<NewDefaults> = {}) {
    setCreating({ date, time: '', professionalId: professionalId || '', ...d });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agenda</h1>
          <p aria-live="polite" className="mt-1 text-sm text-muted">
            {appointments.isSuccess
              ? active.length === 0
                ? 'Nenhuma consulta ativa no período.'
                : `${active.length} ${active.length === 1 ? 'consulta' : 'consultas'} no período · ${confirmed} já confirmada${confirmed === 1 ? '' : 's'} ou em andamento`
              : ' '}
          </p>
        </div>
        {can('appointments:create') && (
          <Button onClick={() => openNew()}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo agendamento
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={view === 'week' ? 'Semana anterior' : 'Dia anterior'} onClick={() => setDate(toDateInput(addDays(day, -step)))}>
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label={view === 'week' ? 'Próxima semana' : 'Próximo dia'} onClick={() => setDate(toDateInput(addDays(day, step)))}>
            <ChevronRight aria-hidden className="h-4 w-4" />
          </Button>
        </div>
        <Button variant="outline" disabled={isCurrent} onClick={() => setDate(todayKey)}>
          Hoje
        </Button>
        <h2 className="mx-2 min-w-0 text-base font-semibold first-letter:uppercase">{title}</h2>
        <label className="relative">
          <span className="sr-only">Ir para a data</span>
          <CalendarDays aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input type="date" className="w-44 pl-9" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can('professionals:read') && (
            <Select aria-label="Profissional" className="w-56" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
              <option value="">Todos os profissionais</option>
              {profs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          <div role="group" aria-label="Visualização" className="flex rounded-lg border bg-card p-0.5">
            {(['day', 'week'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  'h-9 cursor-pointer rounded-md px-3.5 text-sm font-medium transition-colors',
                  view === v ? 'bg-teal-50 text-primary-hover' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {v === 'day' ? 'Dia' : 'Semana'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {appointments.isPending ? (
        <div role="status" aria-label="Carregando agenda" className="space-y-3 rounded-card border bg-card p-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : appointments.isError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-red-200 bg-red-50 px-6 py-12 text-center">
          <p className="font-medium text-red-800">Não foi possível carregar a agenda.</p>
          <Button variant="outline" onClick={() => appointments.refetch()}>
            <RotateCcw aria-hidden className="h-4 w-4" />
            Tentar de novo
          </Button>
        </div>
      ) : (
        <>
          <TimeGrid
            minCol={view === 'week' ? 128 : 200}
            columns={columns}
            byColumn={byColumn}
            startHour={startHour}
            endHour={endHour}
            scrollToMinute={firstMinute}
            canCreate={can('appointments:create')}
            onSelect={(a) => setSelected(a)}
            onSlot={(key, minute) =>
              openNew(
                view === 'day'
                  ? { time: hhmm(minute), professionalId: key === '_' ? '' : key }
                  : { date: key, time: hhmm(minute) },
              )
            }
          />
          {list.length === 0 && (
            <p className="text-center text-sm text-muted">
              Nada marcado neste período.
              {can('appointments:create') && ' Clique em um horário livre da grade para agendar.'}
            </p>
          )}
        </>
      )}

      <AppointmentDialog
        appointment={selected}
        onClose={() => setSelected(null)}
        canUpdate={can('appointments:update')}
        canOpenPatient={can('patients:read')}
        busy={setStatus.isPending}
        onStatus={(a, to) => setStatus.mutate({ id: a.id, status: to, previous: a.status, name: a.patient.name })}
      />
      <NewAppointmentDialog
        defaults={creating}
        professionals={profs}
        onClose={() => setCreating(null)}
        onCreated={(m) => notify(m)}
      />
    </div>
  );
}
