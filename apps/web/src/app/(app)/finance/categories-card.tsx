'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { FinanceSummary, TxType } from '@/lib/api';
import { formatCents } from '@/lib/money';

/** De onde vem e para onde vai o dinheiro: categorias do mês, em barras proporcionais ao maior valor do grupo. */
export function CategoriesCard({ rows, loading }: { rows: FinanceSummary['byCategory']; loading: boolean }) {
  const groups: { type: TxType; title: string; bar: string }[] = [
    { type: 'INCOME', title: 'Receitas', bar: 'bg-teal-500' },
    { type: 'EXPENSE', title: 'Despesas', bar: 'bg-rose-400' },
  ];
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Por categoria</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? (
          <>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">Nada por aqui ainda.</p>
        ) : (
          groups.map((g) => {
            const items = rows.filter((r) => r.type === g.type).sort((a, b) => b.totalCents - a.totalCents);
            if (items.length === 0) return null;
            const max = items[0].totalCents;
            return (
              <div key={g.type}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</h3>
                <ul className="space-y-2.5">
                  {items.map((c) => (
                    <li key={c.category}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate">{c.category}</span>
                        <span className="tnum shrink-0 font-semibold">{formatCents(c.totalCents)}</span>
                      </div>
                      <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${g.bar}`} style={{ width: `${Math.max(4, Math.round((c.totalCents / max) * 100))}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
