'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/form';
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
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não coincidem' });
type Values = z.infer<typeof schema>;

export default function RegisterPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { type: 'MULTIDISCIPLINARY' } });

  async function onSubmit({ confirm: _confirm, ...values }: Values) {
    setError(null);
    try {
      await api('auth/register', { method: 'POST', body: { ...values, phone: values.phone || undefined } });
      queryClient.clear();
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao cadastrar');
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Cadastrar clínica</h1>
        <p className="text-sm text-muted">14 dias de teste. Você será o proprietário da conta.</p>
      </div>
      <FormError message={error} />
      <Field label="Nome da clínica" error={errors.clinicName?.message}>
        <Input {...register('clinicName')} />
      </Field>
      <Field label="Tipo de clínica" error={errors.type?.message}>
        <Select {...register('type')}>
          {CLINIC_TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="E-mail da clínica" error={errors.clinicEmail?.message}>
          <Input type="email" {...register('clinicEmail')} />
        </Field>
        <Field label="Telefone" error={errors.phone?.message}>
          <Input type="tel" {...register('phone')} />
        </Field>
      </div>
      <hr />
      <Field label="Seu nome" error={errors.ownerName?.message}>
        <Input autoComplete="name" {...register('ownerName')} />
      </Field>
      <Field label="Seu e-mail (login)" error={errors.ownerEmail?.message}>
        <Input type="email" autoComplete="email" {...register('ownerEmail')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Senha" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar senha" error={errors.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Criando…' : 'Criar conta'}
      </Button>
      <p className="text-center text-sm">
        Já tem conta?{' '}
        <Link href="/login" className="text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}
