'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { api, ApiError, Claim, ClaimBatch, ClaimStatus, ClaimSummary, fmtISODate, Insurance, Paginated, Patient } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { formatCents, parseMoneyToCents } from '@/lib/money';

const LABEL: Record<ClaimStatus, string> = { DRAFT: 'Rascunho', SUBMITTED: 'Enviada', PAID: 'Paga', DENIED: 'Negada', CANCELED: 'Cancelada' };
const TONE: Record<ClaimStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = { DRAFT: 'neutral', SUBMITTED: 'info', PAID: 'success', DENIED: 'danger', CANCELED: 'neutral' };

const currentCompetence = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export default function BillingPage() {
  const can = useCan();
  const write = can('finance:write');
  const queryClient = useQueryClient();
  const [competence, setCompetence] = useState(currentCompetence());
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  const validCompetence = /^\d{4}-(0[1-9]|1[0-2])$/.test(competence);
  const summary = useQuery({ queryKey: ['billing', 'summary', competence], queryFn: () => api<ClaimSummary>(`billing/summary?competence=${competence}`), enabled: validCompetence });
  const claims = useQuery({
    queryKey: ['billing', 'claims', competence, status],
    queryFn: () => api<Paginated<Claim>>(`billing/claims?pageSize=100&competence=${competence}${status ? `&status=${status}` : ''}`),
    enabled: validCompetence,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['billing'] });
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar');

  const move = useMutation({
    mutationFn: (v: { id: string; body: object }) => api(`billing/claims/${v.id}/transition`, { method: 'POST', body: v.body }),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: fail,
  });

  const t = summary.data?.total;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Faturamento por convênio</h1>
        <p className="text-sm text-muted">Controle das guias: o que foi cobrado, pago e glosado em cada competência. Não gera o arquivo TISS da ANS.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Competência (aaaa-mm)">
          <Input className="w-32" value={competence} maxLength={7} onChange={(e) => setCompetence(e.target.value)} />
        </Field>
        <Field label="Situação">
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            {(Object.keys(LABEL) as ClaimStatus[]).map((s) => (
              <option key={s} value={s}>
                {LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {validCompetence && (
        <a href={`/api/billing/claims/export?competence=${competence}`} className="inline-block text-sm text-teal-700 underline">
          Exportar CSV da competência
        </a>
      )}
      {!validCompetence && <p className="text-sm text-red-700">Use o formato aaaa-mm, por exemplo 2026-11.</p>}

      {t && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Resumo da competência">
          {[
            ['Cobrado', t.billedCents],
            ['Pago', t.paidCents],
            ['Glosa', t.glosaCents],
            ['Em aberto', t.openCents],
          ].map(([label, v]) => (
            <Card key={label as string}>
              <CardContent className="pt-4">
                <p className="text-xs text-muted">{label}</p>
                <p className="text-xl font-semibold">{formatCents(v as number)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {write && <NewClaim competence={competence} onCreated={refresh} onError={fail} />}
      {validCompetence && <Batches competence={competence} write={write} onChanged={refresh} onError={fail} />}
      <FormError message={error} />

      <Card>
        <CardHeader>
          <CardTitle>Guias</CardTitle>
        </CardHeader>
        <CardContent>
          {claims.isPending ? (
            <p className="text-sm text-muted">Carregando…</p>
          ) : !claims.data?.items.length ? (
            <p className="text-sm text-muted">Nenhuma guia nesta competência.</p>
          ) : (
            <ul className="divide-y">
              {claims.data.items.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm" aria-label={`Guia de ${c.patient.name}`}>
                  <div className="min-w-48 flex-1">
                    <p className="font-medium">{c.patient.name}</p>
                    <p className="text-xs text-muted">
                      {c.insurance.name} · {fmtISODate(c.serviceDate)} · {c.description}
                      {c.procedureCode ? ` · TUSS ${c.procedureCode}` : ''}
                    </p>
                    {c.status === 'DENIED' && c.denialReason && <p className="text-xs text-red-700">Motivo: {c.denialReason}</p>}
                  </div>
                  <Badge tone={TONE[c.status]}>{LABEL[c.status]}</Badge>
                  <span className="w-28 text-right tabular-nums">{formatCents(c.amountCents)}</span>
                  {c.glosaCents > 0 && <span className="text-xs text-red-700">glosa {formatCents(c.glosaCents)}</span>}
                  {write && (
                    <span className="flex gap-2">
                      {(c.status === 'DRAFT' || c.status === 'DENIED') && (
                        <Button type="button" size="sm" variant="outline" disabled={move.isPending} onClick={() => move.mutate({ id: c.id, body: { to: 'SUBMITTED' } })}>
                          {c.status === 'DENIED' ? 'Reenviar' : 'Enviar'}
                        </Button>
                      )}
                      {c.status === 'SUBMITTED' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={move.isPending}
                            onClick={() => {
                              const cents = parseMoneyToCents(window.prompt('Valor pago pelo convênio (R$)', (c.amountCents / 100).toFixed(2).replace('.', ',')) ?? '');
                              if (cents) move.mutate({ id: c.id, body: { to: 'PAID', paidAmountCents: cents } });
                            }}
                          >
                            Registrar pagamento
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={move.isPending}
                            onClick={() => {
                              const reason = window.prompt('Motivo da negativa informado pelo convênio');
                              if (reason && reason.trim().length >= 3) move.mutate({ id: c.id, body: { to: 'DENIED', denialReason: reason.trim() } });
                            }}
                          >
                            Registrar negativa
                          </Button>
                        </>
                      )}
                      {(c.status === 'DRAFT' || c.status === 'SUBMITTED') && (
                        <Button type="button" size="sm" variant="ghost" disabled={move.isPending} onClick={() => window.confirm('Cancelar esta guia?') && move.mutate({ id: c.id, body: { to: 'CANCELED' } })}>
                          Cancelar
                        </Button>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function NewClaim({ competence, onCreated, onError }: { competence: string; onCreated: () => void; onError: (e: unknown) => void }) {
  const [insuranceId, setInsuranceId] = useState('');
  const [search, setSearch] = useState('');
  const [patientId, setPatientId] = useState('');
  const [serviceDate, setServiceDate] = useState('');
  const [description, setDescription] = useState('Consulta');
  const [procedureCode, setProcedureCode] = useState('');
  const [authorizationNumber, setAuthorizationNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const insurances = useQuery({ queryKey: ['insurances', 'active'], queryFn: () => api<Insurance[]>('insurances') });
  const patients = useQuery({
    queryKey: ['patients', 'claim-pick', search.trim()],
    queryFn: () => api<Paginated<Patient>>(`patients?pageSize=20${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`),
    enabled: !!insuranceId,
  });
  const eligible = patients.data?.items.filter((p) => p.insuranceId === insuranceId && !p.anonymizedAt) ?? [];

  const create = useMutation({
    mutationFn: (cents: number) =>
      api('billing/claims', {
        method: 'POST',
        body: {
          insuranceId,
          patientId,
          serviceDate,
          description: description.trim(),
          amountCents: cents,
          ...(procedureCode.trim() ? { procedureCode: procedureCode.trim() } : {}),
          ...(authorizationNumber.trim() ? { authorizationNumber: authorizationNumber.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setPatientId('');
      setAmount('');
      setProcedureCode('');
      setAuthorizationNumber('');
      setLocalError(null);
      onCreated();
    },
    onError,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nova guia</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const cents = parseMoneyToCents(amount);
            if (!insuranceId || !patientId) return setLocalError('Escolha o convênio e o paciente');
            if (!serviceDate) return setLocalError('Informe a data do atendimento');
            if (description.trim().length < 2) return setLocalError('Descreva o atendimento');
            if (!cents) return setLocalError('Informe um valor válido');
            setLocalError(null);
            create.mutate(cents);
          }}
        >
          <Field label="Convênio">
            <Select className="w-44" value={insuranceId} onChange={(e) => { setInsuranceId(e.target.value); setPatientId(''); }}>
              <option value="">Escolha…</option>
              {insurances.data?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Buscar paciente">
            <Input className="w-40" value={search} maxLength={100} placeholder="nome ou CPF" onChange={(e) => setSearch(e.target.value)} disabled={!insuranceId} />
          </Field>
          <Field label="Paciente">
            <Select className="w-52" value={patientId} onChange={(e) => setPatientId(e.target.value)} disabled={!insuranceId}>
              <option value="">{insuranceId && !eligible.length ? 'Nenhum paciente deste convênio' : 'Escolha…'}</option>
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data do atendimento">
            <Input type="date" value={serviceDate} placeholder={competence} onChange={(e) => setServiceDate(e.target.value)} />
          </Field>
          <Field label="Descrição">
            <Input className="w-44" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Código TUSS">
            <Input className="w-28" value={procedureCode} maxLength={20} onChange={(e) => setProcedureCode(e.target.value)} />
          </Field>
          <Field label="Autorização">
            <Input className="w-28" value={authorizationNumber} maxLength={40} onChange={(e) => setAuthorizationNumber(e.target.value)} />
          </Field>
          <Field label="Valor (R$)">
            <Input className="w-28" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="150,00" />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            Criar guia
          </Button>
          <div className="w-full">
            <FormError message={localError} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Batches({ competence, write, onChanged, onError }: { competence: string; write: boolean; onChanged: () => void; onError: (e: unknown) => void }) {
  const [insuranceId, setInsuranceId] = useState('');
  const insurances = useQuery({ queryKey: ['insurances', 'active'], queryFn: () => api<Insurance[]>('insurances') });
  const batches = useQuery({ queryKey: ['billing', 'batches', competence], queryFn: () => api<ClaimBatch[]>(`billing/batches?competence=${competence}`) });
  const send = useMutation({
    mutationFn: () => api('billing/batches', { method: 'POST', body: { insuranceId, competence } }),
    onSuccess: onChanged,
    onError,
  });
  const protocol = useMutation({
    mutationFn: (v: { id: string; protocol: string }) => api(`billing/batches/${v.id}`, { method: 'PATCH', body: { protocol: v.protocol } }),
    onSuccess: onChanged,
    onError,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lotes de envio</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {write && (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Convênio do lote">
              <Select className="w-44" value={insuranceId} onChange={(e) => setInsuranceId(e.target.value)}>
                <option value="">Escolha…</option>
                {insurances.data?.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              type="button"
              disabled={!insuranceId || send.isPending}
              onClick={() => window.confirm(`Enviar todas as guias em rascunho de ${competence} deste convênio?`) && send.mutate()}
            >
              Enviar rascunhos como lote
            </Button>
          </div>
        )}
        {!batches.data?.length ? (
          <p className="text-sm text-muted">Nenhum lote nesta competência.</p>
        ) : (
          <ul className="divide-y text-sm">
            {batches.data.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 py-2" aria-label={`Lote de ${b.insurance.name}`}>
                <span className="min-w-40 font-medium">{b.insurance.name}</span>
                <span className="text-muted">
                  {b.claimsCount} {b.claimsCount === 1 ? 'guia' : 'guias'} · {formatCents(b.totalCents)}
                </span>
                <span className="text-xs text-muted">{b.protocol ? `Protocolo ${b.protocol}` : 'Sem protocolo'}</span>
                {write && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const v = window.prompt('Protocolo informado pelo convênio', b.protocol ?? '');
                      if (v && v.trim()) protocol.mutate({ id: b.id, protocol: v.trim() });
                    }}
                  >
                    {b.protocol ? 'Alterar protocolo' : 'Informar protocolo'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
