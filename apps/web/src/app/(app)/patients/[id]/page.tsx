'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FilePlus2, Lock } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
import { PatientEdit } from '@/components/patient-edit';
import { AttachmentsPanel } from '@/components/attachments-panel';
import { PrivacyPanel } from '@/components/privacy-panel';
import { api, ApiError, Paginated, Patient, RecordEntry, ROLE_LABEL } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate, fmtTime } from '@/lib/dates';

const schema = z.object({
  title: z.string().max(150).optional(),
  content: z.string().trim().min(1, 'Escreva o registro').max(20000),
});
type Values = z.infer<typeof schema>;

export default function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [amending, setAmending] = useState<RecordEntry | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canRead = can('medical_records:read');
  const canWrite = can('medical_records:write');

  const patient = useQuery({ queryKey: ['patient', id], queryFn: () => api<Patient>(`patients/${id}`) });
  const records = useQuery({
    queryKey: ['records', id, page],
    queryFn: () => api<Paginated<RecordEntry>>(`patients/${id}/records?page=${page}&pageSize=20`),
    enabled: canRead,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const create = useMutation({
    mutationFn: (v: Values) =>
      api(`patients/${id}/records`, {
        method: 'POST',
        body: { title: v.title || undefined, content: v.content, amendsId: amending?.id },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['records', id] });
      reset();
      setAmending(null);
      setShowForm(false);
      setError(null);
      setPage(1);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar o registro'),
  });

  const data = records.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const originals = new Map((data?.items ?? []).map((e) => [e.id, e]));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/patients" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Pacientes
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{patient.data?.name ?? 'Paciente'}</h1>
        <p className="text-sm text-muted">
          {[patient.data?.phone, patient.data?.email, patient.data?.insurance ? `Convênio ${patient.data.insurance.name}${patient.data.insuranceCardNumber ? ` (${patient.data.insuranceCardNumber})` : ''}` : null, patient.data?.birthDate ? `Nasc. ${fmtDate(patient.data.birthDate)}` : null]
            .filter(Boolean)
            .join(' · ') || ' '}
        </p>
      </div>

      {patient.data && !patient.data.anonymizedAt && can('patients:update') && <PatientEdit key={patient.data.updatedAt ?? patient.data.id} patient={patient.data} />}
      {patient.data && can('privacy:manage') && <PrivacyPanel patient={patient.data} />}

      {!canRead ? (
        <Card>
          <CardContent className="flex items-center gap-3 text-sm text-muted">
            <Lock aria-hidden className="h-5 w-5 shrink-0" />
            Você não tem autorização para acessar prontuários. Solicite ao proprietário da clínica.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Prontuário</h2>
              <p className="text-xs text-muted">Os registros não podem ser editados ou apagados; correções são feitas por adendo. Todo acesso é auditado.</p>
            </div>
            {canWrite && (
              <Button
                onClick={() => {
                  setAmending(null);
                  setShowForm((s) => !s);
                }}
              >
                <FilePlus2 aria-hidden className="h-4 w-4" />
                Novo registro
              </Button>
            )}
          </div>

          {showForm && canWrite && (
            <Card>
              <CardHeader>
                <CardTitle>{amending ? 'Adendo ao registro' : 'Novo registro'}</CardTitle>
                {amending && (
                  <p className="text-xs text-muted">
                    Corrige/complementa o registro de {fmtDate(amending.createdAt)} por {amending.author.name}. O original é preservado.
                  </p>
                )}
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
                  <FormError message={error} />
                  <Field label="Título (opcional)" error={errors.title?.message}>
                    <Input {...register('title')} />
                  </Field>
                  <Field label="Evolução" error={errors.content?.message}>
                    <textarea
                      rows={7}
                      className="w-full rounded-lg border bg-card px-3 py-2 text-sm"
                      {...register('content')}
                    />
                  </Field>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={create.isPending}>
                      {create.isPending ? 'Salvando…' : 'Salvar registro'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setShowForm(false);
                        setAmending(null);
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <ul className="divide-y">
              {data?.items.map((e) => {
                const target = e.amendsId ? originals.get(e.amendsId) : undefined;
                return (
                  <li key={e.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="font-medium text-foreground">
                        {fmtDate(e.createdAt)} {fmtTime(e.createdAt)}
                      </span>
                      <span>
                        {e.author.name} · {ROLE_LABEL[e.author.role] ?? e.author.role}
                      </span>
                      {e.amendsId && <Badge tone="warning">Adendo{target ? ` a ${fmtDate(target.createdAt)}` : ''}</Badge>}
                    </div>
                    {e.title && <p className="font-medium">{e.title}</p>}
                    <p className="text-sm whitespace-pre-wrap">{e.content}</p>
                    {canWrite && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAmending(e);
                          setShowForm(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        Adicionar adendo
                      </Button>
                    )}
                  </li>
                );
              })}
              {data && data.items.length === 0 && (
                <li className="px-5 py-10 text-center text-sm text-muted">Nenhum registro ainda.</li>
              )}
              {records.isError && (
                <li className="px-5 py-6 text-sm text-danger">
                  {records.error instanceof ApiError ? records.error.message : 'Não foi possível carregar o prontuário.'}
                </li>
              )}
            </ul>
            {data && totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-5 py-3 text-sm">
                <span className="text-muted">
                  Página {page} de {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Mais recentes
                  </Button>
                  <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Mais antigos
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </>
      )}

      {canRead && <AttachmentsPanel patientId={id} canWrite={canWrite} />}
    </div>
  );
}
