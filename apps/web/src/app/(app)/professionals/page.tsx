'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Mail, Pencil, Phone, Plus, RotateCcw, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api, Appointment, Professional } from '@/lib/api';
import { isInactive } from '@/lib/appointment-status';
import { useCan } from '@/lib/auth';
import { addDays, startOfDay } from '@/lib/dates';
import { initials } from '@/lib/patient';
import { PALETTE, ProfessionalDialog } from './professional-dialog';

export default function ProfessionalsPage() {
  const can = useCan();
  const [editing, setEditing] = useState<Professional | null>(null);
  const [creating, setCreating] = useState(false);

  const list = useQuery({ queryKey: ['professionals'], queryFn: () => api<Professional[]>('professionals') });

  // Carga de hoje por profissional (só para quem pode ver a agenda).
  const today = startOfDay(new Date());
  const canAgenda = can('appointments:read');
  const day = useQuery({
    queryKey: ['appointments', 'professionals-today', today.toISOString()],
    queryFn: () => api<Appointment[]>(`appointments?from=${today.toISOString()}&to=${addDays(today, 1).toISOString()}`),
    enabled: canAgenda,
  });
  const todayCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of day.data ?? []) if (!isInactive(a.status)) m.set(a.professional.id, (m.get(a.professional.id) ?? 0) + 1);
    return m;
  }, [day.data]);

  const canManage = can('professionals:manage');
  const items = list.data ?? [];
  const usedSpecialties = [...new Set(items.map((p) => p.specialty))];
  // Sugere a primeira cor da paleta que ainda ninguém usa.
  const suggestedColor = (PALETTE.find((c) => !items.some((p) => p.color === c.value)) ?? PALETTE[0]).value;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Profissionais</h1>
          <p aria-live="polite" className="mt-1 text-sm text-muted">
            {list.data ? `${items.length} ${items.length === 1 ? 'profissional' : 'profissionais'} na equipe` : ' '}
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo profissional
          </Button>
        )}
      </div>

      {list.isPending ? (
        <div role="status" aria-label="Carregando profissionais" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-4 rounded-card border bg-card p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-3 w-full" />
            </div>
          ))}
        </div>
      ) : list.isError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-red-200 bg-red-50 px-6 py-12 text-center">
          <p className="font-medium text-red-800">Não foi possível carregar os profissionais.</p>
          <Button variant="outline" onClick={() => list.refetch()}>
            <RotateCcw aria-hidden className="h-4 w-4" />
            Tentar de novo
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-card border bg-card px-6 py-16 text-center">
          <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-primary ring-1 ring-teal-100">
            <UserRound className="h-6 w-6" />
          </span>
          <p className="mt-4 font-semibold">Nenhum profissional cadastrado</p>
          <p className="mt-1 max-w-sm text-sm text-muted">Cadastre quem atende na clínica para poder marcar consultas na Agenda.</p>
          {canManage && (
            <Button className="mt-5" onClick={() => setCreating(true)}>
              <Plus aria-hidden className="h-4 w-4" />
              Cadastrar primeiro profissional
            </Button>
          )}
        </div>
      ) : (
        <ul aria-label="Profissionais" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => {
            const color = p.color ?? 'var(--color-primary)';
            const n = todayCount.get(p.id) ?? 0;
            const registry = [p.registryType, p.registryCode].filter(Boolean).join(' ');
            return (
              <li key={p.id} className="flex flex-col rounded-card border bg-card shadow-[var(--shadow-card)]">
                <div className="flex items-start gap-3.5 p-5">
                  <span
                    aria-hidden
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold text-white"
                    style={{ background: color }}
                  >
                    {initials(p.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-semibold leading-tight">{p.name}</h2>
                    <p className="mt-0.5 truncate text-sm text-muted">{p.specialty}</p>
                    {registry && <span className="tnum mt-2 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{registry}</span>}
                  </div>
                  {canManage && (
                    <Button variant="ghost" size="icon" aria-label={`Editar ${p.name}`} className="-mr-2 -mt-1 text-slate-400 hover:text-foreground" onClick={() => setEditing(p)}>
                      <Pencil aria-hidden className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {(p.email || p.phone) && (
                  <dl className="space-y-1.5 border-t px-5 py-3 text-sm">
                    {p.email && (
                      <div className="flex items-center gap-2.5">
                        <Mail aria-hidden className="h-4 w-4 shrink-0 text-muted" />
                        <dt className="sr-only">E-mail</dt>
                        <dd className="truncate">{p.email}</dd>
                      </div>
                    )}
                    {p.phone && (
                      <div className="flex items-center gap-2.5">
                        <Phone aria-hidden className="h-4 w-4 shrink-0 text-muted" />
                        <dt className="sr-only">Telefone</dt>
                        <dd className="tnum">{p.phone}</dd>
                      </div>
                    )}
                  </dl>
                )}
                {canAgenda && (
                  <Link
                    href="/agenda"
                    className="mt-auto flex items-center justify-between gap-2 rounded-b-card border-t bg-slate-50/60 px-5 py-3 text-sm transition-colors hover:bg-slate-100"
                  >
                    <span className="flex items-center gap-2 text-slate-700">
                      <CalendarDays aria-hidden className="h-4 w-4 text-muted" />
                      <span>
                        {day.isPending ? 'Carregando…' : n === 0 ? 'Sem consultas hoje' : <><span className="tnum font-semibold">{n}</span> {n === 1 ? 'consulta hoje' : 'consultas hoje'}</>}
                      </span>
                    </span>
                    <span className="link-draw font-semibold text-primary">Ver agenda</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ProfessionalDialog open={creating} suggestedColor={suggestedColor} usedSpecialties={usedSpecialties} onClose={() => setCreating(false)} />
      {editing && <ProfessionalDialog open professional={editing} suggestedColor={suggestedColor} usedSpecialties={usedSpecialties} onClose={() => setEditing(null)} />}
    </div>
  );
}
