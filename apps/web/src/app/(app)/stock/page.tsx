'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input, Select } from '@/components/ui/form';
import { api, ApiError, ExpiringBatch, fmtISODate, Paginated, Patient, STOCK_TYPE_LABEL, StockBatch, StockItem, StockMovement, StockMovementType } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate, fmtTime } from '@/lib/dates';

function History({ item }: { item: StockItem }) {
  const q = useQuery({ queryKey: ['stock', 'movements', item.id], queryFn: () => api<Paginated<StockMovement>>(`stock/items/${item.id}/movements?pageSize=20`) });
  return (
    <div className="border-t bg-slate-50 px-5 py-3 text-sm">
      <Batches item={item} />
      <p className="mb-2 font-medium">Histórico de {item.name}</p>
      {q.data?.items.length === 0 && <p className="text-muted">Sem movimentações.</p>}
      <ul className="space-y-1">
        {q.data?.items.map((m) => (
          <li key={m.id} className="flex flex-wrap justify-between gap-2">
            <span>
              {fmtDate(m.createdAt)} {fmtTime(m.createdAt)} · {STOCK_TYPE_LABEL[m.type]} {m.delta > 0 ? `+${m.delta}` : m.delta}
              {m.reason ? ` · ${m.reason}` : ''}
            </span>
            <span className="text-muted">
              saldo {m.balanceAfter}
              {m.userName ? ` · ${m.userName}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface BatchUsage {
  batch: { lotCode: string };
  items: { movementId: string; createdAt: string; quantity: number; patient: { id: string; name: string } }[];
}

function BatchUsageList({ batchId }: { batchId: string }) {
  const q = useQuery({ queryKey: ['stock', 'usage', batchId], queryFn: () => api<BatchUsage>(`stock/batches/${batchId}/usage`) });
  if (q.isPending) return <p className="text-xs text-muted">Carregando…</p>;
  if (q.isError) return <p className="text-xs text-red-700">Não foi possível carregar.</p>;
  if (!q.data.items.length) return <p className="text-xs text-muted">Nenhuma saída vinculada a paciente neste lote.</p>;
  return (
    <ul className="ml-4 list-disc text-xs" aria-label={`Quem recebeu o lote ${q.data.batch.lotCode}`}>
      {q.data.items.map((u) => (
        <li key={u.movementId}>
          {u.patient.name} · {u.quantity} · {fmtDate(u.createdAt)}
        </li>
      ))}
    </ul>
  );
}

function Batches({ item }: { item: StockItem }) {
  const can = useCan();
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['stock', 'batches', item.id], queryFn: () => api<StockBatch[]>(`stock/items/${item.id}/batches`) });
  if (!q.data?.length) return null;
  return (
    <ul className="mb-3 space-y-1">
      {q.data.map((b) => (
        <li key={b.id} className="flex flex-wrap items-center gap-2">
          <span>
            Lote {b.lotCode}: {b.quantity} {item.unit}
            {b.expiresAt ? ` · validade ${fmtISODate(b.expiresAt)}` : ' · sem validade'}
          </span>
          {b.expired && <Badge tone="danger">Vencido</Badge>}
          {!b.expired && b.daysLeft !== null && b.daysLeft <= 30 && <Badge tone="warning">Vence em {b.daysLeft} {b.daysLeft === 1 ? 'dia' : 'dias'}</Badge>}
          {can('patients:read') && (
            <button type="button" className="text-xs text-teal-700 underline" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
              Quem recebeu
            </button>
          )}
          {open === b.id && (
            <div className="w-full">
              <BatchUsageList batchId={b.id} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function MoveForm({ item, onDone, onError }: { item: StockItem; onDone: () => void; onError: (m: string) => void }) {
  const [type, setType] = useState<StockMovementType>('IN');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [lotCode, setLotCode] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [batchId, setBatchId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState(''); // mantém o escolhido na lista mesmo se a busca mudar
  const [patientSearch, setPatientSearch] = useState('');
  const can = useCan();
  const patients = useQuery({
    queryKey: ['patients', 'pick', patientSearch.trim()],
    queryFn: () => api<Paginated<Patient>>(`patients?pageSize=20${patientSearch.trim() ? `&search=${encodeURIComponent(patientSearch.trim())}` : ''}`),
    enabled: can('patients:read') && type === 'OUT',
  });
  const batches = useQuery({ queryKey: ['stock', 'batches', item.id], queryFn: () => api<StockBatch[]>(`stock/items/${item.id}/batches`) });
  const mutation = useMutation({
    mutationFn: () =>
      api(`stock/items/${item.id}/movements`, {
        method: 'POST',
        body: {
          type,
          quantity: Number(quantity),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          ...(type === 'IN' && lotCode.trim() ? { lotCode: lotCode.trim(), ...(expiresAt ? { expiresAt } : {}) } : {}),
          ...(type !== 'IN' && batchId ? { batchId } : {}),
          ...(type === 'OUT' && patientId ? { patientId } : {}),
        },
      }),
    onSuccess: () => {
      setQuantity('');
      setReason('');
      setLotCode('');
      setExpiresAt('');
      setBatchId('');
      setPatientId('');
      setPatientName('');
      setPatientSearch('');
      onDone();
    },
    onError: (e) => onError(e instanceof ApiError ? e.message : 'Falha ao movimentar'),
  });
  return (
    <form
      className="flex flex-wrap items-end gap-3 border-t bg-slate-50 px-5 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(quantity);
        if (!Number.isInteger(n) || n < 0 || (type !== 'ADJUST' && n < 1)) return onError('Informe uma quantidade inteira válida');
        mutation.mutate();
      }}
    >
      <Field label="Tipo">
        <Select className="w-52" value={type} onChange={(e) => setType(e.target.value as StockMovementType)}>
          {(Object.keys(STOCK_TYPE_LABEL) as StockMovementType[]).map((t) => (
            <option key={t} value={t}>
              {STOCK_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={type === 'ADJUST' ? 'Saldo contado' : 'Quantidade'}>
        <Input className="w-28" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      {type === 'IN' ? (
        <>
          <Field label="Lote (opcional)">
            <Input className="w-32" value={lotCode} maxLength={40} onChange={(e) => setLotCode(e.target.value)} />
          </Field>
          <Field label="Validade">
            <Input className="w-40" type="date" value={expiresAt} disabled={!lotCode.trim()} onChange={(e) => setExpiresAt(e.target.value)} />
          </Field>
        </>
      ) : (
        !!batches.data?.length && (
          <Field label="Lote">
            <Select className="w-56" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{type === 'OUT' ? 'Automático (vence primeiro)' : 'Item inteiro'}</option>
              {batches.data.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.lotCode} · {b.quantity}
                  {b.expired ? ' · VENCIDO' : ''}
                </option>
              ))}
            </Select>
          </Field>
        )
      )}
      {type === 'OUT' && can('patients:read') && (
        <>
          <Field label="Buscar paciente">
            <Input className="w-44" value={patientSearch} maxLength={100} placeholder="nome ou CPF" onChange={(e) => setPatientSearch(e.target.value)} />
          </Field>
          <Field label="Paciente (opcional)">
            <Select
              className="w-56"
              value={patientId}
              onChange={(e) => {
                setPatientId(e.target.value);
                setPatientName(patients.data?.items.find((p) => p.id === e.target.value)?.name ?? '');
              }}
            >
              <option value="">Sem vínculo</option>
              {patientId && !patients.data?.items.some((p) => p.id === patientId) && <option value={patientId}>{patientName}</option>}
              {patients.data?.items
                .filter((p) => !p.anonymizedAt)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </Field>
        </>
      )}
      <Field label="Motivo (opcional)">
        <Input className="w-64" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Button type="submit" size="sm" disabled={mutation.isPending}>
        Registrar
      </Button>
    </form>
  );
}

export default function StockPage() {
  const can = useCan();
  const manage = can('stock:manage');
  const queryClient = useQueryClient();
  const [lowOnly, setLowOnly] = useState(false);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('un');
  const [min, setMin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; mode: 'move' | 'history' } | null>(null);

  const list = useQuery({ queryKey: ['stock', 'items', lowOnly], queryFn: () => api<StockItem[]>(`stock/items?includeInactive=true${lowOnly ? '&lowOnly=true' : ''}`) });
  const expiring = useQuery({ queryKey: ['stock', 'expiring'], queryFn: () => api<ExpiringBatch[]>('stock/expiring?days=30') });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['stock'] });
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Falha ao salvar');

  const create = useMutation({
    mutationFn: () => api('stock/items', { method: 'POST', body: { name: name.trim(), unit: unit.trim() || 'un', ...(min ? { minQuantity: Number(min) } : {}) } }),
    onSuccess: () => {
      setName('');
      setMin('');
      setError(null);
      refresh();
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (i: StockItem) => api(`stock/items/${i.id}`, { method: 'PATCH', body: { active: !i.active } }),
    onSuccess: refresh,
    onError: fail,
  });

  const lowCount = list.data?.filter((i) => i.low && i.active).length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Estoque</h1>
        <p className="text-sm text-muted">Insumos e materiais da clínica. O saldo só muda por entrada, saída ou ajuste de inventário, e cada movimentação fica registrada.</p>
      </div>

      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Novo item</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim().length < 2) return setError('Informe o nome do item');
                create.mutate();
              }}
            >
              <Field label="Nome do item">
                <Input className="w-64" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </Field>
              <Field label="Unidade">
                <Input className="w-24" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={12} />
              </Field>
              <Field label="Estoque mínimo">
                <Input className="w-32" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} />
              </Field>
              <Button type="submit" disabled={create.isPending}>
                Adicionar item
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <FormError message={error} />

      {!!expiring.data?.length && (
        <Card role="region" aria-label="Lotes vencidos ou perto de vencer">
          <CardHeader>
            <CardTitle>Validade</CardTitle>
            <p className="text-sm text-muted">Lotes vencidos ou que vencem em até 30 dias. Lote vencido não sai automaticamente: descarte informando o lote.</p>
          </CardHeader>
          <ul className="divide-y text-sm">
            {expiring.data.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                <span>
                  {b.itemName} · lote {b.lotCode} · {b.quantity} {b.unit}
                </span>
                <span className="flex items-center gap-2">
                  {b.expiresAt && fmtISODate(b.expiresAt)}
                  {b.expired ? <Badge tone="danger">Vencido</Badge> : <Badge tone="warning">{b.daysLeft === 0 ? 'Vence hoje' : `Vence em ${b.daysLeft} dias`}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
          Só estoque baixo
        </label>
        {lowCount > 0 && !lowOnly && <Badge tone="warning">{lowCount} em estoque baixo</Badge>}
      </div>

      <Card>
        <ul className="divide-y">
          {list.data?.map((i) => (
            <li key={i.id}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <span className="font-medium">{i.name}</span>
                  {i.sku && <span className="ml-2 text-muted">{i.sku}</span>}
                  {!i.active && <Badge className="ml-2">Inativo</Badge>}
                </div>
                <div className="flex items-center gap-3">
                  <span aria-label={`Saldo de ${i.name}`}>
                    {i.quantity} {i.unit}
                  </span>
                  {i.minQuantity > 0 && <span className="text-xs text-muted">mín. {i.minQuantity}</span>}
                  {i.low && i.active && <Badge tone="warning">Baixo</Badge>}
                  <Button variant="outline" size="sm" aria-label={`Histórico de ${i.name}`} onClick={() => setOpen(open?.id === i.id && open.mode === 'history' ? null : { id: i.id, mode: 'history' })}>
                    Histórico
                  </Button>
                  {manage && i.active && (
                    <Button variant="outline" size="sm" aria-label={`Movimentar ${i.name}`} onClick={() => setOpen(open?.id === i.id && open.mode === 'move' ? null : { id: i.id, mode: 'move' })}>
                      Movimentar
                    </Button>
                  )}
                  {manage && (
                    <Button variant="ghost" size="sm" aria-label={`${i.active ? 'Desativar' : 'Ativar'} ${i.name}`} disabled={toggle.isPending} onClick={() => toggle.mutate(i)}>
                      {i.active ? 'Desativar' : 'Ativar'}
                    </Button>
                  )}
                </div>
              </div>
              {open?.id === i.id && open.mode === 'move' && <MoveForm item={i} onDone={() => { setError(null); refresh(); }} onError={setError} />}
              {open?.id === i.id && open.mode === 'history' && <History item={i} />}
            </li>
          ))}
          {list.data?.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">{lowOnly ? 'Nenhum item em estoque baixo.' : 'Nenhum item cadastrado.'}</li>}
        </ul>
      </Card>
    </div>
  );
}
