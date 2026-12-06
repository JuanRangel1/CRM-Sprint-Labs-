'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError, Insurance } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function InsurancesPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({ queryKey: ['insurances', 'all'], queryFn: () => api<Insurance[]>('insurances?includeInactive=true') });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['insurances'] });
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar');

  const create = useMutation({
    mutationFn: () => api('insurances', { method: 'POST', body: { name: name.trim(), ...(code.trim() ? { code: code.trim() } : {}) } }),
    onSuccess: () => {
      setName('');
      setCode('');
      setError(null);
      refresh();
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (i: Insurance) => api(`insurances/${i.id}`, { method: 'PATCH', body: { active: !i.active } }),
    onSuccess: refresh,
    onError: fail,
  });

  const manage = can('insurances:manage');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Convênios</h1>
        <p className="text-sm text-muted">Convênios aceitos pela clínica. Eles não são apagados: desative para esconder do cadastro, e os pacientes mantêm o histórico.</p>
      </div>

      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Novo convênio</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim().length < 2) return setError('Informe o nome do convênio');
                create.mutate();
              }}
            >
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome do convênio">
                  <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
                </Field>
                <Field label="Código / registro ANS (opcional)">
                  <Input value={code} onChange={(e) => setCode(e.target.value)} maxLength={30} />
                </Field>
              </div>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Salvando…' : 'Adicionar convênio'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {!manage && error && <FormError message={error} />}

      <Card>
        <ul className="divide-y">
          {list.data?.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div>
                <span className="font-medium">{i.name}</span>
                {i.code && <span className="ml-2 text-muted">{i.code}</span>}
              </div>
              <div className="flex items-center gap-3">
                <Badge>{i.active ? 'Ativo' : 'Inativo'}</Badge>
                {manage && (
                  <Button variant="outline" size="sm" aria-label={`${i.active ? 'Desativar' : 'Ativar'} ${i.name}`} disabled={toggle.isPending} onClick={() => toggle.mutate(i)}>
                    {i.active ? 'Desativar' : 'Ativar'}
                  </Button>
                )}
              </div>
            </li>
          ))}
          {list.data?.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">Nenhum convênio cadastrado.</li>}
        </ul>
      </Card>
    </div>
  );
}
