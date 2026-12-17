'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dropdown } from '@/components/ui/dropdown';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';

const CLINIC_TYPES = [
  ['MEDICAL', 'Clínica médica'],
  ['DENTAL', 'Odontológica'],
  ['DERMATOLOGY', 'Dermatológica'],
  ['PHYSIOTHERAPY', 'Fisioterapia'],
  ['PSYCHOLOGY', 'Psicológica'],
  ['AESTHETICS', 'Estética'],
  ['MULTIDISCIPLINARY', 'Multidisciplinar'],
] as const;

const schema = z
  .object({
    clinicName: z.string().min(2, 'Informe o nome da clínica'),
    type: z.enum(CLINIC_TYPES.map(([v]) => v) as [string, ...string[]]),
    clinicEmail: z.email('E-mail da clínica inválido'),
    phone: z.string().optional(),
    ownerName: z.string().min(2, 'Informe seu nome'),
    ownerEmail: z.email('Seu e-mail é inválido'),
    password: z
      .string()
      .min(8, 'Mínimo de 8 caracteres')
      .regex(/[A-Za-z]/, 'Inclua ao menos uma letra')
      .regex(/\d/, 'Inclua ao menos um número'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'As senhas não coincidem',
  });
type Values = z.infer<typeof schema>;

const STEP1_FIELDS = ['clinicName', 'type', 'clinicEmail', 'phone'] as const;
const cta =
  'h-12 rounded-xl text-base shadow-sm shadow-teal-900/10 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] motion-safe:transition-all';

export default function RegisterPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const {
    register,
    control,
    handleSubmit,
    trigger,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { type: 'MULTIDISCIPLINARY' },
  });

  async function onSubmit({ confirm: _confirm, ...values }: Values) {
    setError(null);
    try {
      await api('auth/register', {
        method: 'POST',
        body: { ...values, phone: values.phone || undefined },
      });
      queryClient.clear();
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao cadastrar');
    }
  }

  const field = 'h-12 rounded-xl text-base placeholder:text-muted/60';
  const steps = ['Sobre a clínica', 'Seu acesso'] as const;

  async function next() {
    if (await trigger(STEP1_FIELDS)) {
      setStep(2);
      setFocus('ownerName');
    }
  }

  function back() {
    setStep(1);
    setFocus('clinicName');
  }

  // Enter na etapa 1 avança em vez de tentar enviar o formulário inteiro
  function onFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (step === 1) {
      e.preventDefault();
      void next();
      return;
    }
    void handleSubmit(onSubmit, (errs) => {
      if (STEP1_FIELDS.some((f) => f in errs)) setStep(1);
    })(e);
  }

  return (
    <form onSubmit={onFormSubmit} className="space-y-4" noValidate>
      <div className="space-y-2.5">
        <h1 className="text-3xl font-bold leading-tight tracking-tight">
          Cadastrar <span className="text-primary">sua clínica.</span>
        </h1>
        <p className="text-base text-muted">
          {step === 1 ? 'Comece com 14 dias de teste.' : 'Você será o proprietário da conta.'}
        </p>
      </div>

      <div>
        <div className="flex gap-2" aria-hidden>
          {steps.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i < step ? 'bg-primary' : 'bg-slate-200'}`}
            />
          ))}
        </div>
        <p className="mt-2.5 text-xs font-bold uppercase tracking-wide text-slate-900" aria-live="polite">
          Etapa {step} de 2 · {steps[step - 1]}
        </p>
      </div>

      <FormError message={error} />

      {/* Os dois grupos ficam no DOM (os valores não se perdem); só o da etapa atual aparece */}
      <div hidden={step !== 1} className="space-y-4 motion-safe:animate-[dropdown-in_0.2s_ease-out]">
        <Field label="Nome da clínica" error={errors.clinicName?.message}>
          <Input
            autoComplete="organization"
            placeholder="Ex.: Clínica Vida Saudável"
            className={field}
            {...register('clinicName')}
          />
        </Field>
        <Field label="Tipo de clínica" error={errors.type?.message}>
          <Controller
            control={control}
            name="type"
            render={({ field: f }) => (
              <Dropdown
                name={f.name}
                value={f.value}
                onChange={f.onChange}
                invalid={!!errors.type}
                options={CLINIC_TYPES.map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            )}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail da clínica" error={errors.clinicEmail?.message}>
            <Input type="email" placeholder="contato@clinica.com" className={field} {...register('clinicEmail')} />
          </Field>
          <Field
            label={
              <>
                Telefone <span className="font-medium text-primary">(opcional)</span>
              </>
            }
            error={errors.phone?.message}
          >
            <Input
              type="tel"
              autoComplete="tel"
              placeholder="(00) 00000-0000"
              className={field}
              {...register('phone')}
            />
          </Field>
        </div>
      </div>

      <div hidden={step !== 2} className="space-y-4 motion-safe:animate-[dropdown-in_0.2s_ease-out]">
        <Field label="Seu nome completo" error={errors.ownerName?.message}>
          <Input autoComplete="name" placeholder="Ex.: Maria Souza" className={field} {...register('ownerName')} />
        </Field>
        <Field label="E-mail de acesso" error={errors.ownerEmail?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="voce@suaclinica.com.br"
            className={field}
            {...register('ownerEmail')}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Senha" error={errors.password?.message}>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Mín. 8 caracteres"
              className={field}
              {...register('password')}
            />
          </Field>
          <Field label="Confirmar senha" error={errors.confirm?.message}>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Repita a senha"
              className={field}
              {...register('confirm')}
            />
          </Field>
        </div>
      </div>

      {step === 1 ? (
        <Button type="submit" className={`${cta} w-full`}>
          Continuar
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Button>
      ) : (
        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={back} className="h-12 rounded-xl px-4 text-base">
            <ArrowLeft aria-hidden className="h-4 w-4" />
            Voltar
          </Button>
          <Button type="submit" disabled={isSubmitting} className={`${cta} flex-1`}>
            {isSubmitting ? 'Criando…' : 'Criar minha conta'}
          </Button>
        </div>
      )}

      <p className="text-center text-sm text-muted">
        Já tem conta?{' '}
        <Link href="/login" className="link-draw font-semibold text-primary">
          Entrar
        </Link>
      </p>
    </form>
  );
}
