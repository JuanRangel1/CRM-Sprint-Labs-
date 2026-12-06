'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MessageCircle, Plus, RotateCcw, Search, SearchX, Trash2, UserPlus, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PatientAvatar } from '@/components/patient-avatar';
import { PatientFormDialog } from '@/components/patient-form-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, Paginated, Patient } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate } from '@/lib/dates';
import { ageFrom } from '@/lib/patient';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 15;
const COLS = 'md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_2.5rem]';

export default function PatientsPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Patient | null>(null);

  // Espera o usuário parar de digitar antes de consultar a API.
  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const query = useQuery({
    queryKey: ['patients', { search: term, page }],
    queryFn: () => api<Paginated<Patient>>(`patients?page=${page}&pageSize=${PAGE_SIZE}${term ? `&search=${encodeURIComponent(term)}` : ''}`),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (p: Patient) => api(`patients/${p.id}`, { method: 'DELETE' }),
    onSuccess: (_d, p) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      notify(`${p.name} foi excluído.`);
      setDeleting(null);
    },
    onError: (e) => {
      notify(e instanceof ApiError ? e.message : 'Não foi possível excluir o paciente.');
      setDeleting(null);
    },
  });

  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data && data.total > 0 ? (page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(page * data.pageSize, data.total) : 0;
  const stale = query.isPlaceholderData;
  const noPatientsAtAll = data && data.total === 0 && !term;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pacientes</h1>
          <p aria-live="polite" className="mt-1 text-sm text-muted">
            {data ? (term ? `${data.total} ${data.total === 1 ? 'resultado' : 'resultados'} para “${term}”` : `${data.total} ${data.total === 1 ? 'cadastrado' : 'cadastrados'}`) : ' '}
          </p>
        </div>
        {can('patients:create') && (
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo paciente
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b p-4">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              type="search"
              aria-label="Buscar paciente"
              placeholder="Buscar por nome, CPF ou telefone"
              className="pr-10 pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-slate-100 hover:text-foreground"
              >
                <X aria-hidden className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {query.isPending ? (
          <div role="status" aria-label="Carregando pacientes" className="divide-y">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-48" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
            ))}
          </div>
        ) : query.isError && !data ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <p className="font-medium text-red-800">Não foi possível carregar os pacientes.</p>
            <Button variant="outline" onClick={() => query.refetch()}>
              <RotateCcw aria-hidden className="h-4 w-4" />
              Tentar de novo
            </Button>
          </div>
        ) : noPatientsAtAll ? (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-primary ring-1 ring-teal-100">
              <UserPlus className="h-6 w-6" />
            </span>
            <p className="mt-4 font-semibold">Nenhum paciente cadastrado ainda</p>
            <p className="mt-1 max-w-sm text-sm text-muted">Cadastre o primeiro para começar a agendar consultas e registrar o prontuário.</p>
            {can('patients:create') && (
              <Button className="mt-5" onClick={() => setCreating(true)}>
                <Plus aria-hidden className="h-4 w-4" />
                Cadastrar primeiro paciente
              </Button>
            )}
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <SearchX className="h-6 w-6" />
            </span>
            <p className="mt-4 font-semibold">Nenhum paciente encontrado</p>
            <p className="mt-1 text-sm text-muted">Nada corresponde a “{term}”. Confira a grafia ou tente só o sobrenome.</p>
            <Button variant="outline" className="mt-5" onClick={() => setSearch('')}>
              Limpar busca
            </Button>
          </div>
        ) : (
          <>
            <div aria-hidden className={cn('hidden gap-4 border-b bg-slate-50/70 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted md:grid', COLS)}>
              <span>Paciente</span>
              <span>Contato</span>
              <span>Convênio</span>
              <span>Nascimento</span>
              <span />
            </div>
            <ul aria-label="Pacientes" className={cn('divide-y transition-opacity', stale && 'opacity-60')}>
              {data?.items.map((p) => {
                const age = ageFrom(p.birthDate);
                return (
                  <li key={p.id} className={cn('group relative grid items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-slate-50', COLS)}>
                    <div className="flex min-w-0 items-center gap-3">
                      <PatientAvatar name={p.name} />
                      <div className="min-w-0">
                        <Link href={`/patients/${p.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0 hover:text-primary-hover">
                          {p.name}
                        </Link>
                        <p className="truncate text-xs text-muted md:hidden">{p.phone ?? p.email ?? 'Sem contato'}</p>
                        {age !== null && <p className="hidden text-xs text-muted md:block">{age} {age === 1 ? 'ano' : 'anos'}</p>}
                      </div>
                    </div>
                    <div className="hidden min-w-0 md:block">
                      <p className="flex items-center gap-1.5 truncate text-sm">
                        <span className="tnum truncate">{p.phone ?? '—'}</span>
                        {p.messagingConsent && <MessageCircle aria-label="Autorizou lembretes por mensagem" className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      </p>
                      {p.email && <p className="truncate text-xs text-muted">{p.email}</p>}
                    </div>
                    <div className="hidden md:block">
                      <span
                        className={cn(
                          'inline-flex max-w-full items-center truncate rounded-full px-2.5 py-0.5 text-xs font-medium',
                          p.insurance ? 'bg-sky-50 text-sky-800' : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        {p.insurance?.name ?? 'Particular'}
                      </span>
                    </div>
                    <p className="tnum hidden text-sm text-slate-600 md:block">{p.birthDate ? fmtDate(p.birthDate) : '—'}</p>
                    <div className="absolute top-1/2 right-3 z-10 flex -translate-y-1/2 items-center md:static md:translate-y-0 md:justify-end">
                      {can('patients:delete') ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Excluir ${p.name}`}
                          className="text-slate-300 hover:text-danger focus-visible:text-danger"
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 aria-hidden className="h-4 w-4" />
                        </Button>
                      ) : (
                        <ChevronRight aria-hidden className="hidden h-4 w-4 text-slate-300 md:block" />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-sm">
              <span className="tnum text-muted">
                {first}–{last} de {data?.total}
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <span className="tnum mr-1 hidden text-muted sm:inline">
                    Página {page} de {totalPages}
                  </span>
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Anterior
                  </Button>
                  <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Próxima
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      <PatientFormDialog open={creating} onClose={() => setCreating(false)} />
      <ConfirmDialog
        open={!!deleting}
        title="Excluir paciente?"
        description={
          <>
            <strong className="text-foreground">{deleting?.name}</strong> sairá da lista de pacientes. Essa ação não pode ser desfeita por aqui.
          </>
        }
        confirmLabel="Excluir"
        busy={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}
