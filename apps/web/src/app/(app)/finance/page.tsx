'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, FinanceSummary, Paginated, Transaction } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { CategoriesCard } from './categories-card';
import { FlowChart } from './flow-chart';
import { BalanceCard, FlowCard } from './summary-cards';
import { TransactionDialog } from './transaction-dialog';
import { TransactionsTable } from './transactions-table';

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

type Filter = 'ALL' | 'PENDING' | 'PAID';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'Todos' },
  { id: 'PENDING', label: 'Pendentes' },
  { id: 'PAID', label: 'Pagos' },
];

export default function FinancePage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [month, setMonth] = useState(monthKey(new Date()));
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [cancelTarget, setCancelTarget] = useState<Transaction | null>(null);

  const summary = useQuery({
    queryKey: ['finance', 'summary', month],
    queryFn: () => api<FinanceSummary>(`finance/summary?month=${month}`),
  });
  const list = useQuery({
    queryKey: ['finance', 'list', month],
    queryFn: () => api<Paginated<Transaction>>(`finance/transactions?month=${month}&pageSize=100`),
  });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown>; done: string }) =>
      api(`finance/transactions/${id}`, { method: 'PATCH', body }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      notify(v.done);
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Falha ao atualizar'),
    onSettled: () => setCancelTarget(null),
  });

  const s = summary.data;
  const all = list.data?.items ?? [];
  const items = all.filter((t) => filter === 'ALL' || t.status === filter);
  const emptyText =
    all.length === 0 ? 'Nenhum lançamento neste mês.' : filter === 'PENDING' ? 'Nada pendente neste mês.' : 'Nada pago neste mês.';
  const canWrite = can('finance:write');
  const paid = cancelTarget?.status === 'PAID';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="mt-1 text-sm text-muted">Valores por data de vencimento.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border bg-card p-1 shadow-[var(--shadow-card)]">
            <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </Button>
            <span aria-live="polite" className="min-w-36 text-center text-sm font-semibold">
              {monthLabel(month)}
            </span>
            <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => setMonth((m) => shiftMonth(m, 1))}>
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Button>
          </div>
          {canWrite && (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden className="h-4 w-4" />
              Novo lançamento
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <BalanceCard s={s} loading={summary.isLoading} />
        <FlowCard kind="in" done={s?.receivedCents} open={s?.toReceiveCents} loading={summary.isLoading} />
        <FlowCard kind="out" done={s?.paidCents} open={s?.toPayCents} loading={summary.isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <FlowChart daily={s?.daily ?? []} loading={summary.isLoading} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <CategoriesCard rows={s?.byCategory ?? []} loading={summary.isLoading} />
        </div>
      </div>

      <section aria-label="Lançamentos" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Lançamentos</h2>
          <div role="group" aria-label="Filtrar lançamentos" className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'h-8 rounded-md px-3 text-sm font-medium transition-colors',
                  filter === f.id ? 'bg-card text-foreground shadow-sm' : 'text-muted hover:text-foreground',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <TransactionsTable
          items={items}
          loading={list.isLoading}
          canWrite={canWrite}
          busy={patch.isPending}
          emptyText={emptyText}
          onPay={(t) => patch.mutate({ id: t.id, body: { status: 'PAID' }, done: t.type === 'INCOME' ? 'Marcado como recebido.' : 'Marcado como pago.' })}
          onCancel={setCancelTarget}
        />
      </section>

      <TransactionDialog open={creating} onClose={() => setCreating(false)} />
      <ConfirmDialog
        open={!!cancelTarget}
        title={paid ? 'Estornar lançamento?' : 'Cancelar lançamento?'}
        description={
          paid
            ? `“${cancelTarget?.description}” já foi quitado. Ele será cancelado e deixa de contar no saldo; nada é apagado.`
            : `“${cancelTarget?.description}” será cancelado e deixa de contar nos valores previstos.`
        }
        confirmLabel={paid ? 'Estornar' : 'Cancelar lançamento'}
        busy={patch.isPending}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && patch.mutate({ id: cancelTarget.id, body: { status: 'CANCELED' }, done: 'Lançamento cancelado.' })}
      />
    </div>
  );
}
