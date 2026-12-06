'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { api, ApiError, EXTRA_PERMISSION_LABEL, ROLE_LABEL, TeamUser } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { fmtDate } from '@/lib/dates';

// Papéis hierarquicamente abaixo de cada ator. A API é quem impõe; isto só
// evita oferecer opções que seriam recusadas.
const ASSIGNABLE: Record<string, string[]> = {
  OWNER: ['ADMIN', 'MANAGER', 'RECEPTIONIST', 'PROFESSIONAL', 'FINANCE'],
  ADMIN: ['MANAGER', 'RECEPTIONIST', 'PROFESSIONAL', 'FINANCE'],
  MANAGER: ['RECEPTIONIST', 'PROFESSIONAL', 'FINANCE'],
};
const RANK: Record<string, number> = { OWNER: 100, ADMIN: 80, MANAGER: 60, RECEPTIONIST: 40, PROFESSIONAL: 40, FINANCE: 40 };

const schema = z.object({
  name: z.string().min(2, 'Informe o nome'),
  email: z.email('E-mail inválido'),
  role: z.string().min(1, 'Selecione o papel'),
  specialty: z.string().optional(),
});
type Values = z.infer<typeof schema>;

export default function TeamPage() {
  const can = useCan();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [extras, setExtras] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({ queryKey: ['team'], queryFn: () => api<TeamUser[]>('users') });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const manage = can('users:manage');
  const assignable = ASSIGNABLE[me?.role ?? ''] ?? [];
  // Só pode conceder permissões extras que ele próprio tem (proprietário: todas).
  const grantable = Object.keys(EXTRA_PERMISSION_LABEL).filter((p) => me?.role === 'OWNER' || me?.permissions.includes(p));

  const invite = useMutation({
    mutationFn: (v: Values) =>
      api('users/invite', {
        method: 'POST',
        body: { ...v, specialty: v.role === 'PROFESSIONAL' && v.specialty ? v.specialty : undefined, extraPermissions: extras },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team'] });
      queryClient.invalidateQueries({ queryKey: ['professionals'] });
      reset();
      setExtras([]);
      setShowForm(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao convidar'),
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api(`users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team'] }),
    onError: (e) => window.alert(e instanceof ApiError ? e.message : 'Falha ao atualizar'),
  });

  const resend = useMutation({
    mutationFn: (id: string) => api(`users/${id}/resend-invite`, { method: 'POST' }),
    onSuccess: () => window.alert('Convite reenviado.'),
    onError: (e) => window.alert(e instanceof ApiError ? e.message : 'Falha ao reenviar'),
  });

  function toggleExtra(permission: string) {
    setExtras((cur) => (cur.includes(permission) ? cur.filter((p) => p !== permission) : [...cur, permission]));
  }

  const canTouch = (u: TeamUser) => manage && u.id !== me?.id && (RANK[u.role] ?? 0) < (RANK[me?.role ?? ''] ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Equipe</h1>
          <p className="text-sm text-muted">Usuários e permissões da clínica.</p>
        </div>
        {manage && assignable.length > 0 && (
          <Button onClick={() => setShowForm((s) => !s)}>
            <UserPlus aria-hidden className="h-4 w-4" />
            Convidar usuário
          </Button>
        )}
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Convidar usuário</CardTitle>
            <p className="text-xs text-muted">A pessoa recebe um link por e-mail para definir a própria senha.</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit((v) => invite.mutate(v))} className="space-y-4" noValidate>
              <FormError message={error} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" error={errors.name?.message}>
                  <Input {...register('name')} />
                </Field>
                <Field label="E-mail" error={errors.email?.message}>
                  <Input type="email" {...register('email')} />
                </Field>
                <Field label="Papel" error={errors.role?.message}>
                  <Select {...register('role')}>
                    <option value="">Selecione…</option>
                    {assignable.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </Select>
                </Field>
                {watch('role') === 'PROFESSIONAL' && (
                  <Field label="Especialidade (aparece na agenda)" error={errors.specialty?.message}>
                    <Input {...register('specialty')} />
                  </Field>
                )}
              </div>

              {grantable.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Autorizações específicas</legend>
                  <p className="text-xs text-muted">Acessos sensíveis além do padrão do papel.</p>
                  {grantable.map((p) => (
                    <label key={p} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={extras.includes(p)} onChange={() => toggleExtra(p)} />
                      {EXTRA_PERMISSION_LABEL[p]}
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="flex gap-2">
                <Button type="submit" disabled={invite.isPending}>
                  {invite.isPending ? 'Enviando…' : 'Enviar convite'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted uppercase">
              <tr>
                <th className="px-5 py-3 font-medium">Usuário</th>
                <th className="px-5 py-3 font-medium">Papel</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Último acesso</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.data?.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3">
                    <p className="font-medium">{u.name}</p>
                    <p className="text-xs text-muted">{u.email}</p>
                    {u.extraPermissions.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-1">
                        {u.extraPermissions.map((p) => (
                          <Badge key={p} tone="info">
                            {EXTRA_PERMISSION_LABEL[p] ?? p}
                          </Badge>
                        ))}
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-3">{ROLE_LABEL[u.role] ?? u.role}</td>
                  <td className="px-5 py-3">
                    <Badge tone={u.status === 'ACTIVE' ? 'success' : 'neutral'}>{u.status === 'ACTIVE' ? 'Ativo' : 'Inativo'}</Badge>
                  </td>
                  <td className="px-5 py-3 text-muted">{u.lastLoginAt ? fmtDate(u.lastLoginAt) : 'Nunca'}</td>
                  <td className="space-x-2 px-5 py-3 text-right whitespace-nowrap">
                    {canTouch(u) && u.status === 'ACTIVE' && !u.lastLoginAt && (
                      <Button variant="ghost" size="sm" disabled={resend.isPending} onClick={() => resend.mutate(u.id)}>
                        Reenviar convite
                      </Button>
                    )}
                    {canTouch(u) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={update.isPending}
                        onClick={() => {
                          const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
                          if (next === 'INACTIVE' && !window.confirm(`Desativar ${u.name}? As sessões dela serão encerradas.`)) return;
                          update.mutate({ id: u.id, body: { status: next } });
                        }}
                      >
                        {u.status === 'ACTIVE' ? 'Desativar' : 'Reativar'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
