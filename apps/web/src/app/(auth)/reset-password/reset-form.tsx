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
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'As senhas não coincidem',
  });
type Values = z.infer<typeof schema>;

const field = 'h-12 rounded-xl text-base placeholder:text-muted/60';
const cta =
  'h-12 w-full rounded-xl text-base shadow-sm shadow-teal-900/10 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] motion-safe:transition-all';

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
      <div className="space-y-6">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Link <span className="text-primary">inválido.</span>
          </h1>
          <p className="text-base text-muted">O link de redefinição está incompleto. Solicite um novo.</p>
        </div>
        <Button asChild className={cta}>
          <Link href="/forgot-password">Solicitar novo link</Link>
        </Button>
      </div>
    );
  }

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await api('auth/reset-password', {
        method: 'POST',
        body: { token, password: values.password },
      });
      router.replace('/login');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao redefinir');
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <div className="space-y-3">
        <h1 className="text-3xl font-bold leading-tight tracking-tight">
          Nova <span className="text-primary">senha.</span>
        </h1>
        <p className="text-base text-muted">Escolha uma senha nova. Você será desconectado dos outros dispositivos.</p>
      </div>

      <FormError message={error} />

      <div className="space-y-4">
        <Field label="Nova senha" error={errors.password?.message}>
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Mín. 8 caracteres, com letras e números"
            className={field}
            {...register('password')}
          />
        </Field>
        <Field label="Confirmar senha" error={errors.confirm?.message}>
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Repita a nova senha"
            className={field}
            {...register('confirm')}
          />
        </Field>
      </div>

      <Button type="submit" disabled={isSubmitting} className={cta}>
        {isSubmitting ? 'Salvando…' : 'Redefinir senha'}
      </Button>
    </form>
  );
}
