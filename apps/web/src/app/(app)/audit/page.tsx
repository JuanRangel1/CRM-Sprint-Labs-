'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { api, AUDIT_ACTION_LABEL, AuditItem, Paginated } from '@/lib/api';
import { fromDateInput } from '@/lib/dates';

const PAGE_SIZE = 30;

export default function AuditPage() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const actions = useQuery({ queryKey: ['audit', 'actions'], queryFn: () => api<string[]>('audit/actions') });

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (action) params.set('action', action);
  if (from) params.set('from', fromDateInput(from).toISOString());
  if (to) {
    const end = fromDateInput(to);
    end.setDate(end.getDate() + 1); // inclui o dia final inteiro
    params.set('to', end.toISOString());
  }
  const list = useQuery({
    queryKey: ['audit', params.toString()],
    queryFn: () => api<Paginated<AuditItem>>(`audit?${params}`),
    placeholderData: (prev) => prev,
  });

  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Auditoria</h1>
        <p className="text-sm text-muted">Quem acessou ou alterou dados sensíveis. Os registros não podem ser editados nem apagados, e nunca mostram o conteúdo do prontuário.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Ação">
          <Select className="w-64" value={action} onChange={(e) => reset(setAction)(e.target.value)}>
            <option value="">Todas</option>
            {actions.data?.map((a) => (
              <option key={a} value={a}>
                {AUDIT_ACTION_LABEL[a] ?? a}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="De">
          <Input type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
        </Field>
        <Field label="Até">
          <Input type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
        </Field>
      </div>

      {list.isError && <FormError message="Não foi possível carregar a auditoria." />}

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Quando</th>
                  <th className="px-5 py-3 font-medium">Quem</th>
                  <th className="px-5 py-3 font-medium">O quê</th>
                  <th className="px-5 py-3 font-medium">Paciente</th>
                  <th className="px-5 py-3 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data?.items.map((i) => (
                  <tr key={i.id}>
                    <td className="whitespace-nowrap px-5 py-3">{new Date(i.createdAt).toLocaleString('pt-BR')}</td>
                    <td className="px-5 py-3">{i.userName ?? '—'}</td>
                    <td className="px-5 py-3">{AUDIT_ACTION_LABEL[i.action] ?? i.action}</td>
                    <td className="px-5 py-3">
                      {i.entity === 'Patient' && i.entityId ? (
                        <Link href={`/patients/${i.entityId}`} className="text-primary hover:underline">
                          {i.patientName ?? 'Paciente removido'}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-3 text-muted">{i.ipAddress ?? '—'}</td>
                  </tr>
                ))}
                {list.data && list.data.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-muted">
                      Nenhum registro encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted">
        <span>{total} registro(s)</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span>
            Página {page} de {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Próxima
          </Button>
        </div>
      </div>
    </div>
  );
}
