'use client';

import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { PAYMENT_LABEL, Transaction, TxStatus } from '@/lib/api';
import { formatCents } from '@/lib/money';

const STATUS: Record<TxStatus, { label: string; dot: string }> = {
  PAID: { label: 'Pago', dot: 'bg-emerald-500' },
  PENDING: { label: 'Pendente', dot: 'bg-amber-500' },
  CANCELED: { label: 'Cancelado', dot: 'bg-slate-400' },
};

// vencimento é uma data (sem hora), guardada em UTC: formatar em UTC evita "voltar um dia"
const fmtDue = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: 'short' }).replace('.', '');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function TransactionsTable({
  items,
  loading,
  canWrite,
  busy,
  onPay,
  onCancel,
  emptyText,
}: {
  items: Transaction[];
  loading: boolean;
  canWrite: boolean;
  busy: boolean;
  onPay: (t: Transaction) => void;
  onCancel: (t: Transaction) => void;
  emptyText: string;
}) {
  const today = todayIso();
  return (
    <Card>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr className="border-b bg-slate-50/70">
              <th className="px-5 py-3 font-medium">Vencimento</th>
              <th className="px-5 py-3 font-medium">Lançamento</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Valor</th>
              <th className="px-5 py-3 font-medium">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading &&
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={5} className="px-5 py-3.5">
                    <Skeleton className="h-9 w-full" />
                  </td>
                </tr>
              ))}
            {!loading &&
              items.map((t) => {
                const income = t.type === 'INCOME';
                const overdue = t.status === 'PENDING' && t.dueDate.slice(0, 10) < today;
                return (
                  <tr key={t.id} className={t.status === 'CANCELED' ? 'opacity-55' : 'transition-colors hover:bg-slate-50/60'}>
                    <td className="tnum whitespace-nowrap px-5 py-3 text-muted">{fmtDue(t.dueDate)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${income ? 'bg-teal-50 text-teal-700' : 'bg-rose-50 text-rose-600'}`}>
                          {income ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <p className={`truncate font-medium ${t.status === 'CANCELED' ? 'line-through' : ''}`}>{t.description}</p>
                          <p className="truncate text-xs text-muted">
                            {t.category}
                            {t.patient ? ` · ${t.patient.name}` : ''}
                            {t.paymentMethod ? ` · ${PAYMENT_LABEL[t.paymentMethod] ?? t.paymentMethod}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className="inline-flex items-center gap-2 text-sm">
                        <span aria-hidden className={`h-2 w-2 rounded-full ${overdue ? 'bg-rose-500' : STATUS[t.status].dot}`} />
                        {STATUS[t.status].label}
                        {overdue && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Vencido</span>}
                      </span>
                    </td>
                    <td className={`tnum whitespace-nowrap px-5 py-3 text-right font-semibold ${income ? 'text-teal-700' : 'text-rose-600'}`}>
                      {income ? '' : '− '}
                      {formatCents(t.amountCents)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {canWrite && t.status === 'PENDING' && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => onPay(t)}>
                          {income ? 'Marcar recebido' : 'Marcar pago'}
                        </Button>
                      )}
                      {canWrite && t.status !== 'CANCELED' && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCancel(t)}>
                          {t.status === 'PAID' ? 'Estornar' : 'Cancelar'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center text-muted">
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
