'use client';

import { CalendarDays, Clock, ExternalLink, Phone, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Appointment, AppointmentStatus, STATUS_LABEL } from '@/lib/api';
import { fmtTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { STATUS_INFO, StatusAction } from '@/lib/appointment-status';

export function AppointmentDialog({
  appointment,
  onClose,
  canUpdate,
  canOpenPatient,
  busy,
  onStatus,
}: {
  appointment: Appointment | null;
  onClose: () => void;
  canUpdate: boolean;
  canOpenPatient: boolean;
  busy: boolean;
  onStatus: (a: Appointment, to: AppointmentStatus) => void;
}) {
  const [pending, setPending] = useState<StatusAction | null>(null);
  // Troca de consulta ou de status zera a confirmação em andamento.
  useEffect(() => setPending(null), [appointment?.id, appointment?.status]);

  const a = appointment;
  const info = a ? STATUS_INFO[a.status] : null;
  const Icon = info?.icon;
  const date = a?.startsAt
    ? new Date(a.startsAt).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    : '';

  function run(action: StatusAction) {
    if (!a) return;
    if (action.confirm && pending?.to !== action.to) return setPending(action);
    onStatus(a, action.to);
  }

  return (
    <Modal className="max-w-md" open={!!a} onClose={onClose} title={a?.patient.name ?? ''} description={a ? STATUS_LABEL[a.status] : undefined}>
      {a && info && Icon && (
        <div className="space-y-6">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium', info.pill)}>
            <Icon aria-hidden className="h-4 w-4" />
            {STATUS_LABEL[a.status]}
          </span>

          <dl className="space-y-3.5 text-sm">
            <div className="flex items-start gap-3">
              <CalendarDays aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
              <div>
                <dt className="sr-only">Dia</dt>
                <dd className="font-medium first-letter:uppercase">{date}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
              <div>
                <dt className="sr-only">Horário</dt>
                <dd className="tnum font-medium">
                  {fmtTime(a.startsAt)} às {fmtTime(a.endsAt)}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Stethoscope aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
              <div>
                <dt className="sr-only">Profissional</dt>
                <dd>
                  <span className="font-medium">{a.professional.name}</span>
                  <span className="text-muted"> · {a.professional.specialty}</span>
                </dd>
              </div>
            </div>
            {a.patient.phone && (
              <div className="flex items-start gap-3">
                <Phone aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <dt className="sr-only">Telefone</dt>
                  <dd className="tnum">{a.patient.phone}</dd>
                </div>
              </div>
            )}
            {a.reason && (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5">
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Motivo</dt>
                <dd className="mt-1">{a.reason}</dd>
              </div>
            )}
          </dl>

          {canOpenPatient && (
            <Link href={`/patients/${a.patient.id}`} className="link-draw inline-flex items-center gap-1.5 py-1 text-sm font-semibold text-primary">
              Abrir cadastro do paciente
              <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </Link>
          )}

          {canUpdate && (
            <div className="space-y-3 border-t pt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Atualizar andamento</p>
              {info.next && (
                <Button className="h-11 w-full" disabled={busy} onClick={() => run(info.next!)}>
                  {info.next.label}
                </Button>
              )}
              <div className="flex flex-wrap gap-2">
                {info.others.map((o) => {
                  const confirming = pending?.to === o.to;
                  return (
                    <Button
                      key={o.to}
                      variant={confirming ? 'danger' : 'outline'}
                      className="h-10 flex-1"
                      disabled={busy}
                      onClick={() => run(o)}
                    >
                      {confirming ? `Confirmar: ${o.label.toLowerCase()}` : o.label}
                    </Button>
                  );
                })}
              </div>
              {pending && (
                <p role="status" className="text-xs text-muted">
                  Toque novamente para confirmar. Você poderá desfazer logo em seguida.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
