'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { InsuranceFields } from '@/components/insurance-fields';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, Patient } from '@/lib/api';

const schema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(150),
  document: z.string().trim().max(30).optional(),
  birthDate: z.string().optional(),
  phone: z.string().trim().max(30).optional(),
  messagingConsent: z.boolean().optional(),
  email: z.union([z.literal(''), z.email('E-mail inválido')]).optional(),
  notes: z.string().max(2000).optional(),
  insuranceId: z.string().optional(),
  insuranceCardNumber: z.string().max(40).optional(),
});
type Values = z.infer<typeof schema>;

const FORM_ID = 'paciente-form';

/** Criação omite o que está vazio; edição manda null para limpar um dado opcional. */
function body(v: Values, editing: boolean) {
  const nul = (s?: string) => (s && s.trim() !== '' ? s.trim() : null);
  const all = {
    name: v.name.trim(),
    document: nul(v.document),
    phone: nul(v.phone),
    messagingConsent: !!v.messagingConsent,
    email: nul(v.email),
    notes: nul(v.notes),
    insuranceId: nul(v.insuranceId),
    insuranceCardNumber: nul(v.insuranceCardNumber),
    ...(v.birthDate ? { birthDate: v.birthDate } : {}),
  };
  if (editing) return all;
  return Object.fromEntries(Object.entries(all).filter(([, val]) => val !== null && val !== false));
}

function PatientForm({ patient, onSaved, onPending }: { patient?: Patient; onSaved: () => void; onPending: (p: boolean) => void }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: patient?.name ?? '',
      document: patient?.document ?? '',
      birthDate: patient?.birthDate ? patient.birthDate.slice(0, 10) : '',
      phone: patient?.phone ?? '',
      messagingConsent: patient?.messagingConsent ?? false,
      email: patient?.email ?? '',
      notes: patient?.notes ?? '',
      insuranceId: patient?.insuranceId ?? '',
      insuranceCardNumber: patient?.insuranceCardNumber ?? '',
    },
  });

  const save = useMutation({
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    mutationFn: (v: Values) =>
      patient
        ? api(`patients/${patient.id}`, { method: 'PATCH', body: body(v, true) })
        : api('patients', { method: 'POST', body: body(v, false) }),
    onSuccess: (_d, v) => {
      if (patient) queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      notify(patient ? 'Cadastro atualizado.' : `${v.name.trim()} foi cadastrado.`);
      onSaved();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Não foi possível salvar. Tente novamente.'),
  });

  return (
    <form
      id={FORM_ID}
      onSubmit={(e) => {
        setError(null);
        return handleSubmit((v) => save.mutate(v))(e);
      }}
      noValidate
      className="space-y-5"
    >
      <FormError message={error} />

      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Identificação</legend>
        <Field label="Nome" error={errors.name?.message}>
          <Input data-autofocus autoComplete="off" {...register('name')} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="CPF" error={errors.document?.message}>
            <Input inputMode="numeric" autoComplete="off" {...register('document')} />
          </Field>
          <Field label="Nascimento" error={errors.birthDate?.message}>
            <Input type="date" {...register('birthDate')} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Contato</legend>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <Field label="Telefone" error={errors.phone?.message}>
            <Input type="tel" {...register('phone')} />
          </Field>
          <Field label="E-mail" error={errors.email?.message}>
            <Input type="email" {...register('email')} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-slate-50/60 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]" {...register('messagingConsent')} />
          <span>
            Autorizo receber lembretes de consulta por SMS/WhatsApp neste celular
            <span className="mt-0.5 block text-xs text-muted">Exige celular válido com DDD. Pode ser desligado a qualquer momento.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Atendimento</legend>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <InsuranceFields register={register} current={patient?.insurance} />
        </div>
        <Field label="Observações" error={errors.notes?.message}>
          <textarea rows={3} className="w-full rounded-lg border bg-card px-3 py-2 text-sm" {...register('notes')} />
        </Field>
      </fieldset>
    </form>
  );
}

/** Painel lateral de cadastro (sem `patient`) ou edição (com `patient`). */
export function PatientFormDialog({ open, patient, onClose }: { open: boolean; patient?: Patient; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={patient ? 'Editar cadastro' : 'Novo paciente'}
      description={patient ? patient.name : 'Só o nome é obrigatório; o resto pode ser completado depois.'}
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending} className="h-11 flex-1">
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      }
    >
      {open && <PatientForm patient={patient} onSaved={onClose} onPending={setPending} />}
    </Modal>
  );
}
