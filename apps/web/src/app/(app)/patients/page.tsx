'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { InsuranceFields } from '@/components/insurance-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError, Paginated, Patient } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate } from '@/lib/dates';

const schema = z.object({
  name: z.string().min(2, 'Informe o nome'),
  document: z.string().optional(),
  birthDate: z.string().optional(),
  phone: z.string().optional(),
  messagingConsent: z.boolean().optional(),
  email: z.union([z.literal(''), z.email('E-mail inválido')]).optional(),
  notes: z.string().max(2000).optional(),
  insuranceId: z.string().optional(),
  insuranceCardNumber: z.string().max(40).optional(),
});
type Values = z.infer<typeof schema>;

const clean = (v: Values) =>
  Object.fromEntries(Object.entries(v).filter(([, val]) => val !== undefined && val !== '' && val !== false)) as Record<string, string | boolean>;

export default function PatientsPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['patients', { search: deferred, page }],
    queryFn: () =>
      api<Paginated<Patient>>(`patients?page=${page}&pageSize=15${deferred ? `&search=${encodeURIComponent(deferred)}` : ''}`),
    placeholderData: keepPreviousData,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const create = useMutation({
    mutationFn: (v: Values) => api('patients', { method: 'POST', body: clean(v) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      reset();
      setShowForm(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`patients/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['patients'] }),
  });

  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Pacientes</h1>
          <p className="text-sm text-muted">{data ? `${data.total} cadastrados` : ' '}</p>
        </div>
        {can('patients:create') && (
          <Button onClick={() => setShowForm((s) => !s)}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo paciente
          </Button>
        )}
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Novo paciente</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" error={errors.name?.message}>
                  <Input {...register('name')} />
                </Field>
                <Field label="CPF" error={errors.document?.message}>
                  <Input inputMode="numeric" {...register('document')} />
                </Field>
                <Field label="Nascimento" error={errors.birthDate?.message}>
                  <Input type="date" {...register('birthDate')} />
                </Field>
                <Field label="Telefone" error={errors.phone?.message}>
                  <Input type="tel" {...register('phone')} />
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
                <InsuranceFields register={register} />
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={isSubmitting || create.isPending}>
                  {create.isPending ? 'Salvando…' : 'Salvar'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              aria-label="Buscar paciente"
              placeholder="Buscar por nome, CPF ou telefone"
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted uppercase">
              <tr>
                <th className="px-5 py-3 font-medium">Nome</th>
                <th className="px-5 py-3 font-medium">Contato</th>
                <th className="px-5 py-3 font-medium">Convênio</th>
                <th className="px-5 py-3 font-medium">Nascimento</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {data?.items.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-medium">
                    <Link href={`/patients/${p.id}`} className="text-primary hover:underline">
                      {p.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-muted">{p.phone ?? p.email ?? '—'}</td>
                  <td className="px-5 py-3 text-muted">{p.insurance?.name ?? 'Particular'}</td>
                  <td className="px-5 py-3 text-muted">{p.birthDate ? fmtDate(p.birthDate) : '—'}</td>
                  <td className="px-5 py-3 text-right">
                    {can('patients:delete') && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Excluir ${p.name}`}
                        onClick={() => {
                          if (window.confirm(`Excluir o paciente ${p.name}?`)) remove.mutate(p.id);
                        }}
                      >
                        <Trash2 aria-hidden className="h-4 w-4 text-danger" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {data && data.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-muted">
                    Nenhum paciente encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t px-5 py-3 text-sm">
          <span className="text-muted">
            Página {page} de {totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Próxima
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
