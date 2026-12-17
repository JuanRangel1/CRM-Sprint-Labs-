'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError } from '@/components/ui/form';
import { api, ApiError, ROLE_LABEL } from '@/lib/api';
import { ME_KEY, useCan, useMe } from '@/lib/auth';

/** Quem gerencia o estoque recebe o aviso diário de validade (ver worker). */
const GETS_STOCK_ALERT = new Set(['OWNER', 'ADMIN', 'MANAGER']);

export default function AccountPage() {
  const { data: me } = useMe();
  const can = useCan();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // valor mostrado enquanto o servidor responde; null = usa o da conta
  const [optimistic, setOptimistic] = useState<boolean | null>(null);

  const save = useMutation({
    mutationFn: (stockExpiryEmails: boolean) => api('auth/me/preferences', { method: 'PATCH', body: { stockExpiryEmails } }),
    onSuccess: async () => {
      setError(null);
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      setOptimistic(null);
    },
    onError: (e) => {
      setOptimistic(null); // volta ao valor real da conta
      setSaved(false);
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar');
    },
  });

  const [clinicOptimistic, setClinicOptimistic] = useState<boolean | null>(null);
  const [clinicError, setClinicError] = useState<string | null>(null);
  const [clinicSaved, setClinicSaved] = useState(false);
  const saveClinic = useMutation({
    mutationFn: (stockAlertsEnabled: boolean) => api('clinic/settings', { method: 'PATCH', body: { stockAlertsEnabled } }),
    onSuccess: async () => {
      setClinicError(null);
      setClinicSaved(true);
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      setClinicOptimistic(null);
    },
    onError: (e) => {
      setClinicOptimistic(null);
      setClinicSaved(false);
      setClinicError(e instanceof ApiError ? e.message : 'Não foi possível salvar');
    },
  });

  if (!me) return null;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Minha conta</h1>
        <p className="text-sm text-muted">
          {me.name} · {me.email} · {ROLE_LABEL[me.role] ?? me.role}
        </p>
      </div>

      {me.clinic && GETS_STOCK_ALERT.has(me.role) && (
        <Card>
          <CardHeader>
            <CardTitle>Avisos por e-mail</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <FormError message={error} />
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={optimistic ?? me.preferences.stockExpiryEmails}
                disabled={save.isPending}
                onChange={(e) => {
                  setSaved(false);
                  setOptimistic(e.target.checked);
                  save.mutate(e.target.checked);
                }}
              />
              <span>
                <span className="font-medium">Validade do estoque</span>
                <span className="block text-muted">Receber, no máximo uma vez por dia, a lista de lotes vencidos ou que vencem nos próximos 30 dias.</span>
              </span>
            </label>
            {saved && (
              <p role="status" className="text-sm text-green-700">
                Preferência salva.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {me.clinic && can('clinic:manage') && (
        <Card>
          <CardHeader>
            <CardTitle>Configurações da clínica</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <FormError message={clinicError} />
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={clinicOptimistic ?? me.clinic.stockAlertsEnabled}
                disabled={saveClinic.isPending}
                onChange={(e) => {
                  setClinicSaved(false);
                  setClinicOptimistic(e.target.checked);
                  saveClinic.mutate(e.target.checked);
                }}
              />
              <span>
                <span className="font-medium">Aviso diário de validade do estoque</span>
                <span className="block text-muted">Desmarcar interrompe o e-mail para todos da clínica, independentemente da preferência de cada pessoa.</span>
              </span>
            </label>
            {clinicSaved && (
              <p role="status" className="text-sm text-green-700">
                Configuração salva.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {!(me.clinic && GETS_STOCK_ALERT.has(me.role)) && !can('clinic:manage') && <p className="text-sm text-muted">Não há preferências de aviso disponíveis para o seu papel.</p>}
    </div>
  );
}
