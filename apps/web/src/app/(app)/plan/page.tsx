'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api, daysLeft, fmtBytes, PLAN_LABEL, PLAN_RESOURCE_LABEL, PlanOverview, PlanResource } from '@/lib/api';
import { fmtDate } from '@/lib/dates';

const ORDER: PlanResource[] = ['users', 'professionals', 'patients', 'storageBytes'];

function Meter({ resource, used, limit }: { resource: PlanResource; used: number; limit: number | null }) {
  const fmt = (n: number) => (resource === 'storageBytes' ? fmtBytes(n) : n.toLocaleString('pt-BR'));
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-primary';
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium">{PLAN_RESOURCE_LABEL[resource]}</span>
        <span className="text-muted">{limit === null ? `${fmt(used)} · ilimitado` : `${fmt(used)} de ${fmt(limit)}`}</span>
      </div>
      {limit !== null && (
        <div
          role="progressbar"
          aria-label={PLAN_RESOURCE_LABEL[resource]}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export default function PlanPage() {
  const { data, isPending, error } = useQuery({ queryKey: ['plan'], queryFn: () => api<PlanOverview>('plan') });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Plano</h1>
        <p className="text-sm text-muted">Seu plano e o quanto da capacidade já está em uso. Ao chegar no limite, novos cadastros são bloqueados; consultas e prontuários continuam disponíveis.</p>
      </div>

      {isPending && <p className="text-sm text-muted">Carregando…</p>}
      {error && <p role="alert" className="text-sm text-red-700">Não foi possível carregar o plano.</p>}

      {data && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>{PLAN_LABEL[data.plan]}</CardTitle>
              {data.trialExpired ? <Badge tone="danger">Teste encerrado</Badge> : <Badge tone="success">Ativo</Badge>}
            </div>
            {data.plan === 'TRIAL' && data.trialEndsAt && (
              <p className="text-sm text-muted">
                {data.trialExpired
                  ? `O teste terminou em ${fmtDate(data.trialEndsAt)}.`
                  : `O teste termina em ${fmtDate(data.trialEndsAt)} (${daysLeft(data.trialEndsAt)} dias).`}
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {ORDER.map((r) => (
              <Meter key={r} resource={r} used={data.usage[r].used} limit={data.usage[r].limit} />
            ))}
            <p className="border-t pt-4 text-sm text-muted">Para mudar de plano, fale com o suporte da plataforma.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
