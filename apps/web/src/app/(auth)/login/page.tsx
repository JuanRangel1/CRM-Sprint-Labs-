'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';

const schema = z.object({
  email: z.email('Informe um e-mail válido'),
  password: z.string().min(1, 'Informe a senha'),
});
type Values = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await api('auth/login', { method: 'POST', body: values });
      queryClient.clear();
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Falha ao entrar');
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <div className="space-y-4">
        <h1 className="text-4xl font-bold leading-tight tracking-tight">
          Bem-vindo
          <br />
          <span className="text-primary">de volta.</span>
        </h1>
        <p className="text-base text-muted">Acesse a agenda, os pacientes e o financeiro.</p>
      </div>

      <FormError message={error} />

      <div className="space-y-4">
        <Field label="E-mail" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="voce@suaclinica.com.br"
            className="h-12 rounded-xl text-base placeholder:text-muted/60"
            {...register('email')}
          />
        </Field>
        <Field label="Senha" error={errors.password?.message}>
          <div className="relative">
            <Input
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Sua senha"
              className="h-12 rounded-xl pr-12 text-base placeholder:text-muted/60"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-r-xl text-muted transition-colors hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff aria-hidden className="h-[18px] w-[18px]" />
              ) : (
                <Eye aria-hidden className="h-[18px] w-[18px]" />
              )}
            </button>
          </div>
        </Field>
        <div className="text-right">
          <Link href="/forgot-password" className="link-draw inline-block py-2 text-sm font-medium text-primary">
            Esqueci minha senha
          </Link>
        </div>
      </div>

      <Button
        type="submit"
        disabled={isSubmitting}
        className="h-12 w-full rounded-xl text-base shadow-sm shadow-teal-900/10 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] motion-safe:transition-all"
      >
        {isSubmitting ? 'Entrando…' : 'Entrar no painel'}
      </Button>

      <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        Primeira vez aqui?
        <span className="h-px flex-1 bg-border" />
      </div>

      <Button asChild variant="outline" className="h-12 w-full rounded-xl text-base">
        <Link href="/register">Cadastrar minha clínica</Link>
      </Button>
    </form>
  );
}
