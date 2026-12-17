'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { api, ApiError, Appointment, AppointmentStatus, Paginated, Patient, Professional, STATUS_LABEL } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { addDays, fmtTime, fromDateInput, startOfDay, toDateInput } from '@/lib/dates';

const TONE: Record<AppointmentStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  SCHEDULED: 'neutral',
  CONFIRMED: 'success',
  CHECKED_IN: 'info',
  IN_PROGRESS: 'info',
  COMPLETED: 'success',
  CANCELED: 'danger',
  NO_SHOW: 'warning',
};

const schema = z.object({
  patientId: z.string().min(1, 'Selecione o paciente'),
  professionalId: z.string().min(1, 'Selecione o profissional'),
  time: z.string().min(1, 'Informe o horário'),
  duration: z.coerce.number().int().min(5).max(480),
  reason: z.string().max(200).optional(),
});
type Input_ = z.input<typeof schema>;
type Output_ = z.output<typeof schema>;

export default function AgendaPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(toDateInput(new Date()));
  const [professionalId, setProfessionalId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const day = startOfDay(fromDateInput(date));
  const next = addDays(day, 1);

  const professionals = useQuery({
    queryKey: ['professionals'],
    queryFn: () => api<Professional[]>('professionals'),
    enabled: can('professionals:read'),
  });
  const patients = useQuery({
    queryKey: ['patients', 'select'],
    queryFn: () => api<Paginated<Patient>>('patients?pageSize=100'),
    enabled: can('patients:read') && showForm,
  });
  const appointments = useQuery({
    queryKey: ['appointments', { date, professionalId }],
    queryFn: () =>
      api<Appointment[]>(
        `appointments?from=${day.toISOString()}&to=${next.toISOString()}${professionalId ? `&professionalId=${professionalId}` : ''}`,
      ),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Input_, unknown, Output_>({ resolver: zodResolver(schema), defaultValues: { duration: 30 } });

  const create = useMutation({
    mutationFn: (v: Output_) => {
      const [h, m] = v.time.split(':').map(Number);
      const startsAt = new Date(day);
      startsAt.setHours(h, m, 0, 0);
      const endsAt = new Date(startsAt.getTime() + v.duration * 60_000);
      return api('appointments', {
        method: 'POST',
        body: {
          patientId: v.patientId,
          professionalId: v.professionalId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          reason: v.reason || undefined,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      reset({ duration: 30 });
      setShowForm(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao agendar'),
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) =>
      api(`appointments/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  });

  const label = day.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Agenda</h1>
          <p className="text-sm text-muted capitalize">{label}</p>
        </div>
        {can('appointments:create') && (
          <Button onClick={() => setShowForm((s) => !s)}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo agendamento
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={() => setDate(toDateInput(addDays(day, -1)))}>
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </Button>
        <Input type="date" aria-label="Data" className="w-44" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <Button variant="outline" size="icon" aria-label="Próximo dia" onClick={() => setDate(toDateInput(addDays(day, 1)))}>
          <ChevronRight aria-hidden className="h-4 w-4" />
        </Button>
        <Button variant="ghost" onClick={() => setDate(toDateInput(new Date()))}>
          Hoje
        </Button>
        {can('professionals:read') && (
          <Select aria-label="Profissional" className="w-56" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
            <option value="">Todos os profissionais</option>
            {professionals.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      {showForm && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Novo agendamento</CardTitle>
            <Button variant="ghost" size="icon" aria-label="Fechar" onClick={() => setShowForm(false)}>
              <X aria-hidden className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Paciente" error={errors.patientId?.message}>
                  <Select {...register('patientId')}>
                    <option value="">Selecione…</option>
                    {patients.data?.items.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Profissional" error={errors.professionalId?.message}>
                  <Select {...register('professionalId')}>
                    <option value="">Selecione…</option>
                    {professionals.data?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.specialty}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Horário" error={errors.time?.message}>
                  <Input type="time" {...register('time')} />
                </Field>
                <Field label="Duração (min)" error={errors.duration?.message}>
                  <Select {...register('duration')}>
                    {[15, 30, 45, 60, 90].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="Motivo" error={errors.reason?.message}>
                <Input {...register('reason')} />
              </Field>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Agendando…' : 'Agendar'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <ul className="divide-y">
          {appointments.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="w-24 shrink-0 text-sm font-semibold">
                {fmtTime(a.startsAt)}–{fmtTime(a.endsAt)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{a.patient.name}</p>
                <p className="truncate text-xs text-muted">
                  {a.professional.name} · {a.professional.specialty}
                  {a.reason ? ` · ${a.reason}` : ''}
                </p>
              </div>
              <Badge tone={TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
              {can('appointments:update') && (
                <Select
                  aria-label={`Status de ${a.patient.name}`}
                  className="h-8 w-40 text-xs"
                  value={a.status}
                  onChange={(e) => setStatus.mutate({ id: a.id, status: e.target.value as AppointmentStatus })}
                >
                  {(Object.keys(STATUS_LABEL) as AppointmentStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              )}
            </li>
          ))}
          {appointments.data?.length === 0 && (
            <li className="px-5 py-10 text-center text-sm text-muted">Nenhum agendamento neste dia.</li>
          )}
        </ul>
      </Card>
    </div>
  );
}
