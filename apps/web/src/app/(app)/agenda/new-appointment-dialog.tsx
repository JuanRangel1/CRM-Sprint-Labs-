'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { api, ApiError, Patient, Professional } from '@/lib/api';
import { fromDateInput } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { PatientPicker } from './patient-picker';

export interface NewDefaults {
  date: string; // yyyy-mm-dd
  time: string; // HH:MM ou ''
  professionalId: string;
}

const DURATIONS = [15, 30, 45, 60, 90];
const FORM_ID = 'novo-agendamento';

function Form({
  defaults,
  professionals,
  onDone,
  onPending,
}: {
  defaults: NewDefaults;
  professionals: Professional[];
  onDone: (message: string) => void;
  onPending: (pending: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [professionalId, setProfessionalId] = useState(defaults.professionalId);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [duration, setDuration] = useState(30);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const create = useMutation({
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    mutationFn: () => {
      const [h, m] = time.split(':').map(Number);
      const startsAt = fromDateInput(date);
      startsAt.setHours(h, m, 0, 0);
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);
      return api('appointments', {
        method: 'POST',
        body: {
          patientId: patient!.id,
          professionalId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          reason: reason.trim() || undefined,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      onDone(`Consulta de ${patient!.name} agendada para ${time}.`);
    },
    onError: (e) => setApiError(e instanceof ApiError ? e.message : 'Não foi possível agendar. Tente novamente.'),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!patient) next.patient = 'Selecione o paciente';
    if (!professionalId) next.professional = 'Selecione o profissional';
    if (!date) next.date = 'Informe o dia';
    if (!time) next.time = 'Informe o horário';
    setErrors(next);
    setApiError(null);
    if (Object.keys(next).length === 0) create.mutate();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-5">
      <FormError message={apiError} />
      <Field label="Paciente" error={errors.patient}>
        <PatientPicker value={patient} onChange={setPatient} invalid={!!errors.patient} />
      </Field>
      <Field label="Profissional" error={errors.professional}>
        <Select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)} aria-invalid={!!errors.professional || undefined}>
          <option value="">Selecione…</option>
          {professionals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.specialty}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Dia" error={errors.date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Horário" error={errors.time}>
          <Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Duração</legend>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((m) => (
            <label key={m} className="cursor-pointer">
              <input
                type="radio"
                name="duration"
                value={m}
                checked={duration === m}
                onChange={() => setDuration(m)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'tnum flex h-10 min-w-16 items-center justify-center rounded-lg border bg-card px-3 text-sm font-medium transition-colors hover:bg-slate-50',
                  'peer-checked:border-primary peer-checked:bg-teal-50 peer-checked:text-primary-hover peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary',
                )}
              >
                {m} min
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={<>Motivo <span className="font-normal text-muted">(opcional)</span></>}>
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: retorno, avaliação inicial" />
      </Field>
    </form>
  );
}

export function NewAppointmentDialog({
  defaults,
  professionals,
  onClose,
  onCreated,
}: {
  defaults: NewDefaults | null;
  professionals: Professional[];
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      open={!!defaults}
      onClose={onClose}
      title="Novo agendamento"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <SubmitButton pending={pending} />
        </div>
      }
    >
      {defaults && (
        <Form
          defaults={defaults}
          professionals={professionals}
          onPending={setPending}
          onDone={(m) => {
            onCreated(m);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

/** O botão fica no rodapé do painel, fora do <form>; o atributo form o liga ao formulário. */
function SubmitButton({ pending }: { pending: boolean }) {
  return (
    <Button type="submit" form={FORM_ID} disabled={pending} className="h-11 flex-1">
      {pending ? 'Agendando…' : 'Agendar'}
    </Button>
  );
}
