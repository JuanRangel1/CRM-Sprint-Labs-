'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError, Professional } from '@/lib/api';
import { useCan } from '@/lib/auth';

const schema = z.object({
  name: z.string().min(2, 'Informe o nome'),
  specialty: z.string().min(2, 'Informe a especialidade'),
  registryType: z.string().max(10).optional(),
  registryCode: z.string().max(30).optional(),
});
type Values = z.infer<typeof schema>;

export default function ProfessionalsPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({ queryKey: ['professionals'], queryFn: () => api<Professional[]>('professionals') });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const create = useMutation({
    mutationFn: (v: Values) =>
      api('professionals', {
        method: 'POST',
        body: Object.fromEntries(Object.entries(v).filter(([, val]) => val)),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['professionals'] });
      reset();
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Profissionais</h1>
        <p className="text-sm text-muted">Equipe de atendimento da clínica.</p>
      </div>

      {can('professionals:manage') && (
        <Card>
          <CardHeader>
            <CardTitle>Novo profissional</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Nome" error={errors.name?.message}>
                  <Input {...register('name')} />
                </Field>
                <Field label="Especialidade" error={errors.specialty?.message}>
                  <Input {...register('specialty')} />
                </Field>
                <Field label="Conselho (CRM, CRO…)" error={errors.registryType?.message}>
                  <Input {...register('registryType')} />
                </Field>
                <Field label="Registro" error={errors.registryCode?.message}>
                  <Input {...register('registryCode')} />
                </Field>
              </div>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Salvando…' : 'Adicionar'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <ul className="divide-y">
          {list.data?.map((p) => (
            <li key={p.id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted">{p.specialty}</span>
            </li>
          ))}
          {list.data?.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">Nenhum profissional cadastrado.</li>}
        </ul>
      </Card>
    </div>
  );
}
