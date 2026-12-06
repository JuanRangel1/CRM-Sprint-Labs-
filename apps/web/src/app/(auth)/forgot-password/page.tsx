'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';

const schema = z.object({ email: z.email('Informe um e-mail válido') });
type Values = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await api('auth/forgot-password', { method: 'POST', body: values });
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao enviar');
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Verifique seu e-mail</h1>
        <p className="text-sm text-muted">
          Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha. O link expira em poucos
          minutos.
        </p>
        <Link href="/login" className="text-sm text-primary hover:underline">
          Voltar ao login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Recuperar senha</h1>
        <p className="text-sm text-muted">Informe o e-mail da sua conta.</p>
      </div>
      <FormError message={error} />
      <Field label="E-mail" error={errors.email?.message}>
        <Input type="email" autoComplete="email" {...register('email')} />
      </Field>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Enviando…' : 'Enviar instruções'}
      </Button>
      <Link href="/login" className="block text-center text-sm text-primary hover:underline">
        Voltar ao login
      </Link>
    </form>
  );
}
