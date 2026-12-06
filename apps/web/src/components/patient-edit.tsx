'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { InsuranceFields } from '@/components/insurance-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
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

/** Campo vazio vira null: é assim que a API limpa um dado opcional. */
export function toPatch(v: Values) {
  const nul = (s?: string) => (s && s.trim() !== '' ? s.trim() : null);
  return {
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
}

export function PatientEdit({ patient }: { patient: Patient }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: patient.name,
      document: patient.document ?? '',
      birthDate: patient.birthDate ? patient.birthDate.slice(0, 10) : '',
      phone: patient.phone ?? '',
      messagingConsent: patient.messagingConsent ?? false,
      email: patient.email ?? '',
      notes: patient.notes ?? '',
      insuranceId: patient.insuranceId ?? '',
      insuranceCardNumber: patient.insuranceCardNumber ?? '',
    },
  });

  const save = useMutation({
    mutationFn: (v: Values) => api(`patients/${patient.id}`, { method: 'PATCH', body: toPatch(v) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      setOpen(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar'),
  });

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => { reset(); setOpen(true); }}>
        <Pencil aria-hidden className="h-4 w-4" />
        Editar cadastro
      </Button>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Editar cadastro</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <FormError message={error} />
          </div>
          <Field label="Nome" error={errors.name?.message}>
            <Input {...register('name')} />
          </Field>
          <Field label="CPF" error={errors.document?.message}>
            <Input {...register('document')} />
          </Field>
          <Field label="Nascimento" error={errors.birthDate?.message}>
            <Input type="date" {...register('birthDate')} />
          </Field>
          <Field label="Telefone" error={errors.phone?.message}>
            <Input {...register('phone')} />
          </Field>
          <Field label="E-mail" error={errors.email?.message}>
            <Input type="email" {...register('email')} />
          </Field>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-1" {...register('messagingConsent')} />
            <span>
              Autorizo receber lembretes de consulta por SMS/WhatsApp neste celular
              <span className="block text-xs text-muted">Exige celular válido com DDD. Pode ser desligado a qualquer momento.</span>
            </span>
          </label>
          <InsuranceFields register={register} current={patient.insurance} />
          <div className="sm:col-span-2">
            <Field label="Observações" error={errors.notes?.message}>
              <textarea rows={3} className="w-full rounded-lg border bg-card px-3 py-2 text-sm" {...register('notes')} />
            </Field>
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
