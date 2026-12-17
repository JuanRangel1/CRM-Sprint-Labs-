'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Paperclip } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormError, Input } from '@/components/ui/form';
import { api } from '@/lib/api';

interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  description: string | null;
  createdAt: string;
}

const MAX_BYTES = 10 * 1024 * 1024;

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** Upload multipart direto no BFF (o helper `api` só fala JSON). */
async function upload(patientId: string, file: File, description: string) {
  const form = new FormData();
  form.append('file', file);
  if (description.trim()) form.append('description', description.trim());
  const res = await fetch(`/api/patients/${patientId}/attachments`, { method: 'POST', body: form });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.message === 'string' ? body.message : 'Falha ao enviar o arquivo');
  }
}

export function AttachmentsPanel({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({ queryKey: ['attachments', patientId], queryFn: () => api<Attachment[]>(`patients/${patientId}/attachments`) });

  const send = useMutation({
    mutationFn: () => upload(patientId, file!, description),
    onSuccess: () => {
      setFile(null);
      setDescription('');
      setError(null);
      if (inputRef.current) inputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['attachments', patientId] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Falha ao enviar'),
  });

  const pick = (f: File | null) => {
    setError(f && f.size > MAX_BYTES ? 'O arquivo tem mais de 10 MB.' : null);
    setFile(f && f.size <= MAX_BYTES ? f : null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <span className="inline-flex items-center gap-2">
            <Paperclip aria-hidden className="h-4 w-4" />
            Anexos (exames e documentos)
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite && (
          <form
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (file) send.mutate();
            }}
          >
            <Field label="Arquivo (PDF, PNG, JPEG ou WebP, até 10 MB)">
              <Input ref={inputRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </Field>
            <Field label="Descrição (opcional)">
              <Input value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <Button type="submit" disabled={!file || send.isPending}>
              {send.isPending ? 'Enviando…' : 'Anexar'}
            </Button>
          </form>
        )}
        <FormError message={error} />
        {canWrite && <p className="text-xs text-muted">Anexos fazem parte do prontuário: não podem ser editados nem apagados depois de enviados.</p>}

        <ul className="divide-y rounded-lg border">
          {list.data?.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{a.fileName}</p>
                <p className="text-xs text-muted">
                  {size(a.sizeBytes)} · {new Date(a.createdAt).toLocaleString('pt-BR')}
                  {a.description ? ` · ${a.description}` : ''}
                </p>
              </div>
              <a
                href={`/api/patients/${patientId}/attachments/${a.id}/download`}
                aria-label={`Baixar ${a.fileName}`}
                className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline"
              >
                <Download aria-hidden className="h-4 w-4" />
                Baixar
              </a>
            </li>
          ))}
          {list.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Nenhum anexo.</li>}
        </ul>
      </CardContent>
    </Card>
  );
}
