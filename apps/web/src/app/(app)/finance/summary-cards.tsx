'use client';

import { BrandMark } from '@/components/brand';
import { Skeleton } from '@/components/ui/skeleton';
import type { FinanceSummary } from '@/lib/api';
import { formatCents } from '@/lib/money';

const pct = (done: number, total: number) => (total <= 0 ? 0 : Math.min(100, Math.round((done / total) * 100)));

/** Saldo do mês: o que já entrou menos o que já saiu, e o previsto se tudo for quitado. */
export function BalanceCard({ s, loading }: { s?: FinanceSummary; loading: boolean }) {
  const negative = (s?.balanceCents ?? 0) < 0;
  const soft = negative ? 'text-rose-100' : 'text-teal-100';
  return (
    <section
      aria-label="Saldo do mês"
      className={`relative overflow-hidden rounded-card bg-gradient-to-br p-5 text-white shadow-[var(--shadow-card)] transition-colors sm:p-6 ${
        negative ? 'from-rose-950 via-rose-800 to-rose-600' : 'from-teal-900 via-teal-800 to-teal-600'
      }`}
    >
      <BrandMark className="pointer-events-none absolute -bottom-10 -right-8 h-52 w-52 text-black opacity-[0.16]" />
      <div className="relative">
        <p className={`text-sm font-medium ${soft}`}>Saldo realizado</p>
        {loading || !s ? (
          <Skeleton className="mt-3 h-11 w-48 bg-white/20" />
        ) : (
          <p className="tnum mt-1 text-4xl font-bold tracking-tight sm:text-[2.6rem]">{formatCents(s.balanceCents)}</p>
        )}
        <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-sm">
          <div>
            <dt className={`text-xs ${soft}`}>Saldo previsto</dt>
            <dd className="tnum mt-0.5 font-semibold">{s ? formatCents(s.projectedCents) : '–'}</dd>
          </div>
          <div>
            <dt className={`text-xs ${soft}`}>Ainda em aberto</dt>
            <dd className="tnum mt-0.5 font-semibold">{s ? formatCents(s.toReceiveCents + s.toPayCents) : '–'}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

/** Receitas ou despesas do mês: o realizado, o que falta e uma barra de progresso. */
export function FlowCard({
  kind,
  done,
  open,
  loading,
}: {
  kind: 'in' | 'out';
  done?: number;
  open?: number;
  loading: boolean;
}) {
  const income = kind === 'in';
  const total = (done ?? 0) + (open ?? 0);
  const p = pct(done ?? 0, total);
  return (
    <section
      aria-label={income ? 'Receitas do mês' : 'Despesas do mês'}
      className="rounded-card border bg-card p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted">{income ? 'Recebido' : 'Pago'}</p>
        <span className="tnum text-xs font-semibold text-muted">{loading ? '' : `${p}% do previsto`}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-9 w-40" />
      ) : (
        <p className={`tnum mt-1 text-3xl font-bold tracking-tight ${income ? 'text-teal-700' : 'text-rose-600'}`}>{formatCents(done ?? 0)}</p>
      )}
      <div
        role="progressbar"
        aria-label={income ? 'Parte da receita já recebida' : 'Parte da despesa já paga'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p}
        className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ${income ? 'bg-teal-600' : 'bg-rose-500'}`} style={{ width: `${p}%` }} />
      </div>
      <p className="tnum mt-3 text-sm text-muted">
        {income ? 'A receber' : 'A pagar'}: <span className="font-semibold text-foreground">{open === undefined ? '–' : formatCents(open)}</span>
      </p>
    </section>
  );
}
