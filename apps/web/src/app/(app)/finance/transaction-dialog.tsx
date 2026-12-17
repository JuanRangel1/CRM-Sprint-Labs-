'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, PAYMENT_LABEL, TxType } from '@/lib/api';
import { parseMoneyToCents } from '@/lib/money';
import { cn } from '@/lib/utils';

const FORM_ID = 'lancamento-form';
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const TYPES = [
  ['INCOME', 'Receita', 'peer-checked:border-teal-600 peer-checked:bg-teal-50 peer-checked:text-teal-800'],
  ['EXPENSE', 'Despesa', 'peer-checked:border-rose-500 peer-checked:bg-rose-50 peer-checked:text-rose-700'],
] as const;

function TransactionForm({ onSaved, onPending }: { onSaved: () => void; onPending: (p: boolean) => void }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [type, setType] = useState<TxType>('INCOME');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(today());
  const [paidNow, setPaidNow] = useState(false);
  const [method, setMethod] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('finance/transactions', { method: 'POST', body }),
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      notify(type === 'INCOME' ? 'Receita lançada.' : 'Despesa lançada.');
      onSaved();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar'),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyToCents(amount);
    if (description.trim().length < 2) return setError('Informe a descrição');
    if (category.trim().length < 2) return setError('Informe a categoria');
    if (cents === null) return setError('Informe um valor válido, ex.: 150,00');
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

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-5">
      <FormError message={error} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Tipo</legend>
        <div className="grid grid-cols-2 gap-2">
          {TYPES.map(([v, l, on]) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="tipo" className="peer sr-only" checked={type === v} onChange={() => setType(v)} />
              <span
                className={cn(
                  'flex h-10 items-center justify-center rounded-lg border text-sm font-medium transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary',
                  on,
                )}
              >
                {l}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <Field label="Descrição">
          <Input data-autofocus value={description} onChange={(e) => setDescription(e.target.value)} />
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
      <label className="flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2.5 text-sm">
        <input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} className="h-4 w-4" />
        Já foi {type === 'INCOME' ? 'recebido' : 'pago'}
      </label>
    </form>
  );
}

export function TransactionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo lançamento"
      description="Receita ou despesa, por data de vencimento."
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending} className="h-11 flex-1">
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      }
    >
      {open && <TransactionForm onSaved={onClose} onPending={setPending} />}
    </Modal>
  );
}
