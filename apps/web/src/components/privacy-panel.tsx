'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
import { api, ApiError, Patient } from '@/lib/api';

/** Baixa o JSON como arquivo no navegador. */
function download(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PrivacyPanel({ patient }: { patient: Patient }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportedWithoutRecords, setExportedWithoutRecords] = useState(false);

  const exportData = useMutation({
    mutationFn: () => api<{ recordsIncluded: boolean }>(`patients/${patient.id}/export`),
    onSuccess: (data) => {
      download(`paciente-${patient.id}.json`, data);
      setExportedWithoutRecords(!data.recordsIncluded);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao exportar'),
  });

  const anonymize = useMutation({
    mutationFn: () => api(`patients/${patient.id}/anonymize`, { method: 'POST', body: { reason: reason.trim(), confirm: true } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      setConfirming(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Falha ao anonimizar'),
  });

  if (patient.anonymizedAt) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 text-sm text-muted">
          <ShieldAlert aria-hidden className="h-5 w-5 shrink-0" />
          Dados pessoais anonimizados em {new Date(patient.anonymizedAt).toLocaleDateString('pt-BR')}. Prontuário e histórico financeiro foram mantidos, sem identificação.
        </CardContent>
      </Card>
    );
  }

  const canConfirm = reason.trim().length >= 5 && typed.trim() === patient.name;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Privacidade (LGPD)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => exportData.mutate()} disabled={exportData.isPending}>
            <Download aria-hidden className="h-4 w-4" />
            {exportData.isPending ? 'Gerando…' : 'Exportar dados do titular'}
          </Button>
          {exportedWithoutRecords && (
            <span className="text-xs text-muted">O prontuário não foi incluído: seu usuário não tem autorização de prontuário.</span>
          )}
        </div>

        {!confirming ? (
          <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
            Anonimizar paciente
          </Button>
        ) : (
          <div className="space-y-3 rounded-lg border border-red-200 p-4">
            <p className="text-sm">
              Isso remove nome, CPF, contatos, endereço e observações, e <strong>não pode ser desfeito</strong>. O prontuário e os lançamentos financeiros são mantidos, sem identificação.
            </p>
            <Field label="Motivo (ficará na auditoria)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            </Field>
            <Field label={`Digite o nome do paciente para confirmar: ${patient.name}`}>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" disabled={!canConfirm || anonymize.isPending} onClick={() => anonymize.mutate()}>
                {anonymize.isPending ? 'Anonimizando…' : 'Anonimizar definitivamente'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
