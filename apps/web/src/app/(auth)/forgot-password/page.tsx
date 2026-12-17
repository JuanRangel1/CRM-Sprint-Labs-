'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';

const schema = z.object({ email: z.email('Informe um e-mail válido') });
type Values = z.infer<typeof schema>;

const cta =
  'h-12 w-full rounded-xl text-base shadow-sm shadow-teal-900/10 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] motion-safe:transition-all';
const secondary = 'h-12 w-full rounded-xl text-base';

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
      <div className="space-y-6">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-primary ring-1 ring-teal-100">
          <MailCheck aria-hidden className="h-6 w-6" />
        </span>
        <div className="space-y-3">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Verifique <span className="text-primary">seu e-mail.</span>
          </h1>
          <p className="text-base text-muted">
            Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha. O link expira em poucos
            minutos.
          </p>
          <p className="text-sm text-muted">Não chegou? Confira a caixa de spam.</p>
        </div>
        <div className="flex flex-col gap-3">
          <Button type="button" variant="outline" onClick={() => setSent(false)} className={secondary}>
            Usar outro e-mail
          </Button>
          <BackToLogin />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <div className="space-y-3">
        <h1 className="text-3xl font-bold leading-tight tracking-tight">
          Recuperar <span className="text-primary">senha.</span>
        </h1>
        <p className="text-base text-muted">Informe o e-mail da sua conta e enviaremos as instruções.</p>
      </div>

      <FormError message={error} />

      <Field label="E-mail" error={errors.email?.message}>
        <Input
          type="email"
          autoComplete="email"
          placeholder="voce@suaclinica.com.br"
          className="h-12 rounded-xl text-base placeholder:text-muted/60"
          {...register('email')}
        />
      </Field>

      <Button type="submit" disabled={isSubmitting} className={cta}>
        {isSubmitting ? 'Enviando…' : 'Enviar instruções'}
      </Button>

      <BackToLogin />
    </form>
  );
}

function BackToLogin() {
  return (
    <Link
      href="/login"
      className="link-draw flex w-fit items-center gap-2 self-center justify-self-center py-2 mx-auto text-sm font-semibold text-primary"
    >
      <ArrowLeft aria-hidden className="h-4 w-4" />
      Voltar ao login
    </Link>
  );
}
