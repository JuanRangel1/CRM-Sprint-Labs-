'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, RecordEntry } from '@/lib/api';
import { fmtDate } from '@/lib/dates';

const schema = z.object({
  title: z.string().max(150).optional(),
  content: z.string().trim().min(1, 'Escreva o registro').max(20000),
});
type Values = z.infer<typeof schema>;
const FORM_ID = 'registro-form';

function RecordForm({ patientId, amending, onSaved, onPending }: { patientId: string; amending: RecordEntry | null; onSaved: () => void; onPending: (p: boolean) => void }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const create = useMutation({
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    mutationFn: (v: Values) =>
      api(`patients/${patientId}/records`, {
        method: 'POST',
        body: { title: v.title || undefined, content: v.content, amendsId: amending?.id },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['records', patientId] });
      notify(amending ? 'Adendo registrado.' : 'Registro salvo no prontuário.');
      onSaved();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Não foi possível salvar o registro.'),
  });

  return (
    <form
      id={FORM_ID}
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        setError(null);
        return handleSubmit((v) => create.mutate(v))(e);
      }}
    >
      <FormError message={error} />
      {amending && (
        <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          Corrige ou complementa o registro de {fmtDate(amending.createdAt)} por {amending.author.name}. O original é preservado.
        </p>
      )}
      <Field label="Título (opcional)" error={errors.title?.message}>
        <Input {...register('title')} />
      </Field>
      <Field label="Evolução" error={errors.content?.message}>
        <textarea data-autofocus rows={12} className="w-full rounded-lg border bg-card px-3 py-2 text-sm leading-relaxed" {...register('content')} />
      </Field>
      <p className="text-xs text-muted">Depois de salvo, o registro não pode ser editado nem apagado; correções são feitas por adendo. Todo acesso é auditado.</p>
    </form>
  );
}

export function RecordSheet({ open, patientId, amending, onClose }: { open: boolean; patientId: string; amending: RecordEntry | null; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={amending ? 'Adendo ao registro' : 'Novo registro'}
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending} className="h-11 flex-1">
            {pending ? 'Salvando…' : 'Salvar registro'}
          </Button>
        </div>
      }
    >
      {open && <RecordForm patientId={patientId} amending={amending} onSaved={onClose} onPending={setPending} />}
    </Sheet>
  );
}
