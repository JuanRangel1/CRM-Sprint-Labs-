'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, FilePlus2, HeartHandshake, Lock, Mail, MessageCircle, Pencil, Phone, RotateCcw, ShieldOff } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AttachmentsPanel } from '@/components/attachments-panel';
import { PatientAvatar } from '@/components/patient-avatar';
import { PatientFormDialog } from '@/components/patient-form-dialog';
import { PrivacyPanel } from '@/components/privacy-panel';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError, Paginated, Patient, RecordEntry, ROLE_LABEL } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate, fmtTime } from '@/lib/dates';
import { ageFrom, initials } from '@/lib/patient';
import { cn } from '@/lib/utils';
import { RecordSheet } from './record-sheet';

function Fact({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="truncate text-sm font-medium">{children}</dd>
      </div>
    </div>
  );
}

export default function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [amending, setAmending] = useState<RecordEntry | null>(null);

  const canRead = can('medical_records:read');
  const canWrite = can('medical_records:write');

  const patient = useQuery({ queryKey: ['patient', id], queryFn: () => api<Patient>(`patients/${id}`) });
  const records = useQuery({
    queryKey: ['records', id, page],
    queryFn: () => api<Paginated<RecordEntry>>(`patients/${id}/records?page=${page}&pageSize=20`),
    enabled: canRead,
  });

  const p = patient.data;
  const data = records.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const originals = new Map((data?.items ?? []).map((e) => [e.id, e]));
  const age = ageFrom(p?.birthDate);

  function openRecord(target: RecordEntry | null) {
    setAmending(target);
    setRecording(true);
  }

  return (
    <div className="space-y-5">
      <Link href="/patients" className="link-draw inline-flex items-center gap-1.5 py-1 text-sm font-semibold text-primary">
        <ArrowLeft aria-hidden className="h-4 w-4" />
        Pacientes
      </Link>

      {patient.isError ? (
        <Card>
          <CardContent role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="font-medium text-red-800">
              {patient.error instanceof ApiError && patient.error.status === 404 ? 'Paciente não encontrado.' : 'Não foi possível carregar o paciente.'}
            </p>
            <Button variant="outline" onClick={() => patient.refetch()}>
              <RotateCcw aria-hidden className="h-4 w-4" />
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
            <div className="flex min-w-0 items-center gap-4">
              {p ? <PatientAvatar name={p.name} className="h-16 w-16 text-xl" /> : <Skeleton className="h-16 w-16 rounded-full" />}
              <div className="min-w-0">
                {p ? <h1 className="truncate text-2xl font-bold tracking-tight">{p.name}</h1> : <Skeleton className="h-7 w-56" />}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium">
                  {age !== null && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">{age} {age === 1 ? 'ano' : 'anos'}</span>}
                  {p && (
                    <span className={cn('rounded-full px-2.5 py-0.5', p.insurance ? 'bg-sky-50 text-sky-800' : 'bg-slate-100 text-slate-600')}>
                      {p.insurance ? `Convênio ${p.insurance.name}` : 'Particular'}
                    </span>
                  )}
                  {p?.messagingConsent && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-primary-hover">
                      <MessageCircle aria-hidden className="h-3 w-3" />
                      Recebe lembretes
                    </span>
                  )}
                  {p?.anonymizedAt && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">
                      <ShieldOff aria-hidden className="h-3 w-3" />
                      Anonimizado
                    </span>
                  )}
                </div>
              </div>
            </div>
            {p && !p.anonymizedAt && can('patients:update') && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden className="h-4 w-4" />
                Editar cadastro
              </Button>
            )}
          </div>

          {p && (p.phone || p.email || p.birthDate || p.insurance) && (
            <dl className="grid gap-x-6 gap-y-4 border-t px-5 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
              {p.phone && <Fact icon={Phone} label="Telefone"><span className="tnum">{p.phone}</span></Fact>}
              {p.email && <Fact icon={Mail} label="E-mail">{p.email}</Fact>}
              {p.birthDate && <Fact icon={CalendarDays} label="Nascimento"><span className="tnum">{fmtDate(p.birthDate)}</span></Fact>}
              {p.insurance && (
                <Fact icon={HeartHandshake} label="Carteirinha">
                  <span className="tnum">{p.insuranceCardNumber ?? 'Não informada'}</span>
                </Fact>
              )}
            </dl>
          )}
          {p?.notes && (
            <div className="border-t bg-amber-50/50 px-5 py-3.5 sm:px-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Observações</p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{p.notes}</p>
            </div>
          )}
        </Card>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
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
                  <h2 className="text-lg font-semibold tracking-tight">Prontuário</h2>
                  <p className="text-sm text-muted">{data ? `${data.total} ${data.total === 1 ? 'registro' : 'registros'}` : ' '}</p>
                </div>
                {canWrite && (
                  <Button onClick={() => openRecord(null)}>
                    <FilePlus2 aria-hidden className="h-4 w-4" />
                    Novo registro
                  </Button>
                )}
              </div>

              {records.isPending ? (
                <div role="status" aria-label="Carregando prontuário" className="space-y-3">
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : records.isError ? (
                <Card>
                  <CardContent role="alert" className="text-sm text-danger">
                    {records.error instanceof ApiError ? records.error.message : 'Não foi possível carregar o prontuário.'}
                  </CardContent>
                </Card>
              ) : data && data.items.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <p className="text-sm text-muted">Nenhum registro ainda.</p>
                    {canWrite && <p className="mt-1 text-xs text-muted">Use “Novo registro” para anotar a primeira evolução.</p>}
                  </CardContent>
                </Card>
              ) : (
                <ul aria-label="Registros do prontuário" className="space-y-3">
                  {data?.items.map((e) => {
                    const target = e.amendsId ? originals.get(e.amendsId) : undefined;
                    return (
                      <li key={e.id} className={cn('rounded-card border bg-card p-5 shadow-[var(--shadow-card)]', e.amendsId && 'border-l-4 border-l-amber-400')}>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-primary-hover ring-1 ring-teal-100">
                            {initials(e.author.name)}
                          </span>
                          <span className="text-sm text-slate-700">
                            {e.author.name} · {ROLE_LABEL[e.author.role] ?? e.author.role}
                          </span>
                          <span className="tnum text-xs text-muted">
                            {fmtDate(e.createdAt)} às {fmtTime(e.createdAt)}
                          </span>
                          {e.amendsId && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                              Adendo{target ? ` a ${fmtDate(target.createdAt)}` : ''}
                            </span>
                          )}
                        </div>
                        {e.title && <p className="mt-3 font-semibold">{e.title}</p>}
                        <p className={cn('text-sm leading-relaxed whitespace-pre-wrap', e.title ? 'mt-1' : 'mt-3')}>{e.content}</p>
                        {canWrite && (
                          <Button variant="ghost" size="sm" className="-ml-3 mt-3 text-primary" onClick={() => openRecord(e)}>
                            Adicionar adendo
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {data && totalPages > 1 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="tnum text-muted">
                    Página {page} de {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
                      Mais recentes
                    </Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((n) => n + 1)}>
                      Mais antigos
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          {canRead && <AttachmentsPanel patientId={id} canWrite={canWrite} />}
          {p && can('privacy:manage') && <PrivacyPanel patient={p} />}
        </div>
      </div>

      {p && <PatientFormDialog open={editing} patient={p} onClose={() => setEditing(false)} />}
      <RecordSheet open={recording} patientId={id} amending={amending} onClose={() => { setRecording(false); setAmending(null); }} />
    </div>
  );
}
