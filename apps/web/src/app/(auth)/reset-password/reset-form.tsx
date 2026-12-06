'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';

const schema = z
  .object({
    password: z
      .string()
      .min(8, 'Mínimo de 8 caracteres')
      .regex(/[A-Za-z]/, 'Inclua ao menos uma letra')
      .regex(/\d/, 'Inclua ao menos um número'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não coincidem' });
type Values = z.infer<typeof schema>;

export function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get('token');
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  if (!token) {
    return (
      <div className="space-y-3">
        <h1 className="text-xl font-semibold">Link inválido</h1>
        <p className="text-sm text-muted">O link de redefinição está incompleto. Solicite um novo.</p>
        <Link href="/forgot-password" className="text-sm text-primary hover:underline">
          Solicitar novo link
        </Link>
      </div>
    );
  }

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await api('auth/reset-password', { method: 'POST', body: { token, password: values.password } });
      router.replace('/login');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao redefinir');
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Nova senha</h1>
        <p className="text-sm text-muted">Escolha uma senha nova. Você será desconectado dos outros dispositivos.</p>
      </div>
      <FormError message={error} />
      <Field label="Nova senha" error={errors.password?.message}>
        <Input type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <Field label="Confirmar senha" error={errors.confirm?.message}>
        <Input type="password" autoComplete="new-password" {...register('confirm')} />
      </Field>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Salvando…' : 'Redefinir senha'}
      </Button>
    </form>
  );
}
