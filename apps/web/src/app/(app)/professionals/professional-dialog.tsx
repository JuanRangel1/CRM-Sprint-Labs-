'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { SuggestInput } from '@/components/ui/suggest-input';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, Professional } from '@/lib/api';

/** Cores da agenda: distintas entre si e com contraste suficiente para o texto branco do avatar. */
export const PALETTE = [
  { value: '#0d9488', name: 'Verde-azulado' },
  { value: '#2563eb', name: 'Azul' },
  { value: '#d97706', name: 'Âmbar' },
  { value: '#0e7490', name: 'Ciano' },
  { value: '#e11d48', name: 'Rosa' },
  { value: '#4d7c0f', name: 'Verde-limão' },
  { value: '#c2410c', name: 'Laranja' },
  { value: '#475569', name: 'Grafite' },
];

/** Sugestões de especialidade; as já usadas pela clínica vêm antes. O campo aceita qualquer texto. */
const COMMON_SPECIALTIES = [
  'Cardiologia', 'Clínica geral', 'Dermatologia', 'Endocrinologia', 'Enfermagem', 'Fisioterapia', 'Fonoaudiologia', 'Ginecologia',
  'Neurologia', 'Nutrição', 'Odontologia', 'Oftalmologia', 'Ortopedia', 'Pediatria', 'Psicologia', 'Psiquiatria', 'Urologia',
];

const schema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(150),
  specialty: z.string().trim().min(2, 'Informe a especialidade').max(100),
  registryType: z.string().trim().max(10).optional(),
  registryCode: z.string().trim().max(30).optional(),
  email: z.union([z.literal(''), z.email('E-mail inválido')]).optional(),
  phone: z.string().trim().max(30).optional(),
  color: z.string().optional(),
});
type Values = z.infer<typeof schema>;
const FORM_ID = 'profissional-form';

function body(v: Values, editing: boolean) {
  const nul = (s?: string) => (s && s.trim() !== '' ? s.trim() : null);
  const all = {
    name: v.name.trim(),
    specialty: v.specialty.trim(),
    registryType: nul(v.registryType),
    registryCode: nul(v.registryCode),
    email: nul(v.email),
    phone: nul(v.phone),
    color: nul(v.color),
  };
  return editing ? all : Object.fromEntries(Object.entries(all).filter(([, val]) => val !== null));
}

function ProfessionalForm({ professional, suggestedColor, usedSpecialties, onSaved, onPending }: { professional?: Professional; suggestedColor: string; usedSpecialties: string[]; onSaved: () => void; onPending: (p: boolean) => void }) {
  const suggestions = [...new Set([...usedSpecialties, ...COMMON_SPECIALTIES])];
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: professional?.name ?? '',
      specialty: professional?.specialty ?? '',
      registryType: professional?.registryType ?? '',
      registryCode: professional?.registryCode ?? '',
      email: professional?.email ?? '',
      phone: professional?.phone ?? '',
      color: professional?.color ?? suggestedColor,
    },
  });

  const save = useMutation({
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    mutationFn: (v: Values) =>
      professional
        ? api(`professionals/${professional.id}`, { method: 'PATCH', body: body(v, true) })
        : api('professionals', { method: 'POST', body: body(v, false) }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ['professionals'] });
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      notify(professional ? 'Cadastro atualizado.' : `${v.name.trim()} foi adicionado à equipe.`);
      onSaved();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Não foi possível salvar. Tente novamente.'),
  });

  return (
    <form
      id={FORM_ID}
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        setError(null);
        return handleSubmit((v) => save.mutate(v))(e);
      }}
    >
      <FormError message={error} />
      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Profissional</legend>
        <Field label="Nome" error={errors.name?.message}>
          <Input data-autofocus autoComplete="off" {...register('name')} />
        </Field>
        <Field label="Especialidade" error={errors.specialty?.message}>
          <Controller
            control={control}
            name="specialty"
            render={({ field }) => (
              <SuggestInput
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                suggestions={suggestions}
                invalid={!!errors.specialty}
                placeholder="Escolha ou digite"
              />
            )}
          />
        </Field>
        <div className="grid grid-cols-[8rem_1fr] gap-4">
          <Field label="Conselho" error={errors.registryType?.message}>
            <Input placeholder="CRM, CRO…" autoComplete="off" {...register('registryType')} />
          </Field>
          <Field label="Registro" error={errors.registryCode?.message}>
            <Input autoComplete="off" {...register('registryCode')} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Contato</legend>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <Field label="E-mail" error={errors.email?.message}>
            <Input type="email" {...register('email')} />
          </Field>
          <Field label="Telefone" error={errors.phone?.message}>
            <Input type="tel" {...register('phone')} />
          </Field>
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Cor na agenda</legend>
        <p className="mb-3 text-sm text-muted">Identifica este profissional na grade da Agenda e no Painel.</p>
        <div className="flex flex-wrap gap-2.5">
          {PALETTE.map((c) => (
            <label key={c.value} className="cursor-pointer">
              <input type="radio" value={c.value} className="peer sr-only" {...register('color')} />
              <span
                title={c.name}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white ring-offset-2 transition-shadow peer-checked:ring-2 peer-checked:ring-slate-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-primary [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
                style={{ background: c.value }}
              >
                <Check aria-hidden className="h-4 w-4" />
                <span className="sr-only">{c.name}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </form>
  );
}

export function ProfessionalDialog({ open, professional, suggestedColor, usedSpecialties, onClose }: { open: boolean; professional?: Professional; suggestedColor: string; usedSpecialties: string[]; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={professional ? 'Editar profissional' : 'Novo profissional'}
      description={professional ? professional.name : 'Quem atende na clínica e aparece na Agenda.'}
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending} className="h-11 flex-1">
            {pending ? 'Salvando…' : professional ? 'Salvar' : 'Adicionar'}
          </Button>
        </div>
      }
    >
      {open && <ProfessionalForm professional={professional} suggestedColor={suggestedColor} usedSpecialties={usedSpecialties} onSaved={onClose} onPending={setPending} />}
    </Modal>
  );
}
