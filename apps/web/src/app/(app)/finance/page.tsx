'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import {
  api,
  ApiError,
  FinanceSummary,
  PAYMENT_LABEL,
  Paginated,
  Transaction,
  TxStatus,
  TxType,
} from '@/lib/api';
import { useCan } from '@/lib/auth';
import { formatCents, parseMoneyToCents } from '@/lib/money';

const STATUS: Record<TxStatus, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  PAID: { label: 'Pago', tone: 'success' },
  PENDING: { label: 'Pendente', tone: 'warning' },
  CANCELED: { label: 'Cancelado', tone: 'danger' },
};

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};
// vencimento é uma data (sem hora), guardada em UTC: formatar em UTC evita "voltar um dia"
const fmtDue = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'UTC' });

export default function FinancePage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(monthKey(new Date()));
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<TxType>('INCOME');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paidNow, setPaidNow] = useState(false);
  const [method, setMethod] = useState('');

  const summary = useQuery({
    queryKey: ['finance', 'summary', month],
    queryFn: () => api<FinanceSummary>(`finance/summary?month=${month}`),
  });
  const list = useQuery({
    queryKey: ['finance', 'list', month],
    queryFn: () => api<Paginated<Transaction>>(`finance/transactions?month=${month}&pageSize=100`),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance'] });

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('finance/transactions', { method: 'POST', body }),
    onSuccess: () => {
      refresh();
      setDescription('');
      setCategory('');
      setAmount('');
      setPaidNow(false);
      setMethod('');
      setShowForm(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar'),
  });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`finance/transactions/${id}`, { method: 'PATCH', body }),
    onSuccess: refresh,
    onError: (e) => window.alert(e instanceof ApiError ? e.message : 'Falha ao atualizar'),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyToCents(amount);
    if (cents === null) return setError('Informe um valor válido, ex.: 150,00');
    if (description.trim().length < 2) return setError('Informe a descrição');
    if (category.trim().length < 2) return setError('Informe a categoria');
    if (!dueDate) return setError('Informe o vencimento');
    setError(null);
    create.mutate({
      type,
      description: description.trim(),
      category: category.trim(),
      amountCents: cents,
      dueDate,
      status: paidNow ? 'PAID' : 'PENDING',
      paymentMethod: method || undefined,
    });
  }

  const s = summary.data;
  const chart = (s?.daily ?? []).map((d) => ({
    dia: d.date.slice(8),
    Receitas: d.incomeCents / 100,
    Despesas: d.expenseCents / 100,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Financeiro</h1>
          <p className="text-sm text-muted">Valores por data de vencimento.</p>
        </div>
        {can('finance:write') && (
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus aria-hidden className="h-4 w-4" />
            Novo lançamento
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </Button>
        <span className="min-w-40 text-center text-sm font-semibold capitalize">{monthLabel(month)}</span>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setMonth((m) => shiftMonth(m, 1))}>
          <ChevronRight aria-hidden className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Recebido" value={s?.receivedCents} tone="text-success" />
        <Stat label="A receber" value={s?.toReceiveCents} />
        <Stat label="Pago" value={s?.paidCents} tone="text-danger" />
        <Stat label="A pagar" value={s?.toPayCents} />
        <Stat label="Saldo realizado" value={s?.balanceCents} bold />
        <Stat label="Saldo previsto" value={s?.projectedCents} bold />
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Novo lançamento</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4" noValidate>
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Tipo">
                  <Select value={type} onChange={(e) => setType(e.target.value as TxType)}>
                    <option value="INCOME">Receita</option>
                    <option value="EXPENSE">Despesa</option>
                  </Select>
                </Field>
                <Field label="Descrição">
                  <Input value={description} onChange={(e) => setDescription(e.target.value)} />
                </Field>
                <Field label="Categoria">
                  <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Consultas, Aluguel…" />
                </Field>
                <Field label="Valor (R$)">
                  <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="150,00" />
                </Field>
                <Field label="Vencimento">
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
                <Field label="Forma de pagamento">
                  <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                    <option value="">—</option>
                    {Object.entries(PAYMENT_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} />
                Já foi {type === 'INCOME' ? 'recebido' : 'pago'}
              </label>
              <div className="flex gap-2">
                <Button type="submit" disabled={create.isPending}>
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

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Movimento por dia</CardTitle>
          </CardHeader>
          <CardContent>
            {chart.length === 0 ? (
              <p className="text-sm text-muted">Sem lançamentos neste mês.</p>
            ) : (
              <div className="h-64" role="img" aria-label="Gráfico de receitas e despesas por dia do mês">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="dia" tickLine={false} fontSize={12} />
                    <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} />
                    <Tooltip formatter={(v) => formatCents(Math.round(Number(v) * 100))} cursor={{ fill: '#f1f5f9' }} />
                    <Legend />
                    <Bar dataKey="Receitas" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Despesas" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Por categoria</CardTitle>
          </CardHeader>
          <CardContent>
            {(s?.byCategory.length ?? 0) === 0 ? (
              <p className="text-sm text-muted">Nada por aqui ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {s?.byCategory.map((c) => (
                  <li key={`${c.type}-${c.category}`} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {c.category} <span className="text-xs text-muted">({c.type === 'INCOME' ? 'receita' : 'despesa'})</span>
                    </span>
                    <span className="font-medium">{formatCents(c.totalCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted uppercase">
              <tr>
                <th className="px-5 py-3 font-medium">Vencimento</th>
                <th className="px-5 py-3 font-medium">Descrição</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Valor</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.data?.items.map((t) => (
                <tr key={t.id} className={t.status === 'CANCELED' ? 'opacity-50' : undefined}>
                  <td className="px-5 py-3 whitespace-nowrap">{fmtDue(t.dueDate)}</td>
                  <td className="px-5 py-3">
                    <p className="font-medium">{t.description}</p>
                    <p className="text-xs text-muted">
                      {t.category}
                      {t.patient ? ` · ${t.patient.name}` : ''}
                      {t.paymentMethod ? ` · ${PAYMENT_LABEL[t.paymentMethod] ?? t.paymentMethod}` : ''}
                    </p>
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                  </td>
                  <td className={`px-5 py-3 text-right font-medium whitespace-nowrap ${t.type === 'INCOME' ? 'text-success' : 'text-danger'}`}>
                    {t.type === 'EXPENSE' ? '− ' : ''}
                    {formatCents(t.amountCents)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {can('finance:write') && t.status === 'PENDING' && (
                      <Button size="sm" variant="outline" disabled={patch.isPending} onClick={() => patch.mutate({ id: t.id, body: { status: 'PAID' } })}>
                        {t.type === 'INCOME' ? 'Marcar recebido' : 'Marcar pago'}
                      </Button>
                    )}
                    {can('finance:write') && t.status !== 'CANCELED' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={patch.isPending}
                        onClick={() => {
                          const msg = t.status === 'PAID' ? 'Estornar (cancelar) este lançamento já pago?' : 'Cancelar este lançamento?';
                          if (window.confirm(msg)) patch.mutate({ id: t.id, body: { status: 'CANCELED' } });
                        }}
                      >
                        {t.status === 'PAID' ? 'Estornar' : 'Cancelar'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data && list.data.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted">
                    Nenhum lançamento neste mês.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value, tone, bold }: { label: string; value: number | undefined; tone?: string; bold?: boolean }) {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-muted">{label}</p>
        <p className={`mt-1 text-2xl ${bold ? 'font-bold' : 'font-semibold'} ${tone ?? ''}`}>
          {value === undefined ? '–' : formatCents(value)}
        </p>
      </CardContent>
    </Card>
  );
}
