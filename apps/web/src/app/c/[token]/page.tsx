'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form';

interface PublicAppointment {
  clinicName: string;
  patientFirstName: string;
  professionalName: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: string;
  canConfirm: boolean;
  canCancel: boolean;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(token: string, action?: 'confirm' | 'cancel'): Promise<T> {
  const res = await fetch(`/api/public/appointments/${token}${action ? `/${action}` : ''}`, {
    method: action ? 'POST' : 'GET',
    headers: action ? { 'content-type': 'application/json' } : undefined,
    body: action ? '{}' : undefined,
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, typeof body.message === 'string' ? body.message : 'Falha na solicitação');
  return body as T;
}

const when = (a: PublicAppointment) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeStyle: 'short', timeZone: a.timeZone }).format(new Date(a.startsAt));

export default function ConfirmAppointmentPage() {
  const { token } = useParams<{ token: string }>();
  const queryClient = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const view = useQuery({
    queryKey: ['public-appointment', token],
    queryFn: () => call<PublicAppointment>(token),
    retry: false,
  });

  const act = useMutation({
    mutationFn: (action: 'confirm' | 'cancel') => call<PublicAppointment>(token, action),
    onSuccess: (data) => {
      queryClient.setQueryData(['public-appointment', token], data);
      setConfirmCancel(false);
      setError(null);
    },
    onError: (e) => {
      setError(e instanceof Error ? e.message : 'Falha na solicitação');
      queryClient.invalidateQueries({ queryKey: ['public-appointment', token] });
    },
  });

  if (view.isPending) return <p className="text-center text-sm text-muted">Carregando…</p>;

  if (view.isError) {
    return (
      <div className="space-y-2 text-center">
        <h1 className="text-lg font-semibold">Link inválido</h1>
        <p className="text-sm text-muted">Este link não existe ou foi digitado incorretamente. Fale com a clínica para confirmar a sua consulta.</p>
      </div>
    );
  }

  const a = view.data;
  const statusText =
    a.status === 'CONFIRMED' ? 'Consulta confirmada ✔' : a.status === 'CANCELED' ? 'Consulta cancelada' : a.status === 'SCHEDULED' ? 'Aguardando a sua confirmação' : 'Esta consulta não pode mais ser alterada por aqui';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Olá, {a.patientFirstName}!</h1>
        <p className="mt-1 text-sm text-muted">Sua consulta na {a.clinicName}:</p>
      </div>

      <div className="rounded-lg border p-4">
        <p className="font-semibold capitalize">{when(a)}</p>
        <p className="text-sm text-muted">com {a.professionalName}</p>
        <p role="status" className="mt-3 text-sm font-medium">
          {statusText}
        </p>
      </div>

      <FormError message={error} />

      {a.canConfirm && (
        <Button className="w-full" disabled={act.isPending} onClick={() => act.mutate('confirm')}>
          Confirmar presença
        </Button>
      )}

      {a.canCancel &&
        (confirmCancel ? (
          <div className="space-y-2 rounded-lg border border-red-200 p-4">
            <p className="text-sm">Tem certeza de que deseja cancelar esta consulta?</p>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" disabled={act.isPending} onClick={() => act.mutate('cancel')}>
                Sim, cancelar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(false)}>
                Voltar
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" className="w-full" onClick={() => setConfirmCancel(true)}>
            Cancelar consulta
          </Button>
        ))}

      <p className="text-xs text-muted">Para remarcar, entre em contato com a clínica.</p>
    </div>
  );
}
