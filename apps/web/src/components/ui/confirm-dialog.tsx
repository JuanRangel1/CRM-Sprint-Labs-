'use client';

import { TriangleAlert } from 'lucide-react';
import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './button';
import { useDialog } from './use-dialog';

/** Confirmação de ação destrutiva, no lugar do window.confirm. O foco inicial vai para "Cancelar". */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(open, ref, onCancel);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden className="sheet-backdrop absolute inset-0 bg-slate-900/40" onClick={onCancel} />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-panel relative w-full max-w-sm rounded-2xl bg-card p-6 shadow-2xl"
      >
        <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-danger ring-1 ring-red-100">
          <TriangleAlert className="h-5 w-5" />
        </span>
        <h2 id={titleId} className="mt-4 text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1.5 text-sm text-muted">{description}</p>
        <div className="mt-6 flex gap-3">
          <Button data-autofocus variant="outline" className="h-11 flex-1" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="danger" className="h-11 flex-1" onClick={onConfirm} disabled={busy}>
            {busy ? 'Excluindo…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
