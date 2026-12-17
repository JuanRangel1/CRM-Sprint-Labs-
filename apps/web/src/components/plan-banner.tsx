'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, daysLeft, PlanOverview } from '@/lib/api';

/** Aviso discreto quando o teste está acabando ou já acabou. Some em planos pagos. */
export function PlanBanner({ canManage }: { canManage: boolean }) {
  const { data } = useQuery({ queryKey: ['plan'], queryFn: () => api<PlanOverview>('plan'), staleTime: 60_000 });
  if (!data || data.plan !== 'TRIAL' || !data.trialEndsAt) return null;

  const left = daysLeft(data.trialEndsAt);
  if (!data.trialExpired && left > 3) return null;

  const text = data.trialExpired
    ? 'Seu período de teste terminou. Você ainda consulta tudo, mas não pode cadastrar novos registros.'
    : `Seu período de teste termina em ${left} ${left === 1 ? 'dia' : 'dias'}.`;

  return (
    <div role="status" className={`px-5 py-2 text-sm ${data.trialExpired ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}>
      {text}{' '}
      {canManage && (
        <Link href="/plan" className="font-semibold underline">
          Ver plano
        </Link>
      )}
    </div>
  );
}
