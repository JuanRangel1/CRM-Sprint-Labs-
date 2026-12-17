import { Activity, CalendarClock, CheckCheck, CircleCheck, UserCheck, UserX, XCircle, type LucideIcon } from 'lucide-react';
import type { AppointmentStatus } from '@/lib/api';

export interface StatusAction {
  to: AppointmentStatus;
  label: string;
  /** Pede uma segunda confirmação antes de aplicar. */
  confirm?: boolean;
}

interface StatusInfo {
  icon: LucideIcon;
  /** Classes do bloco na grade (fundo + texto). */
  block: string;
  /** Classes da pílula de status. */
  pill: string;
  /** Ação principal sugerida (o próximo passo natural do atendimento). */
  next?: StatusAction;
  /** Outras ações possíveis. */
  others: StatusAction[];
}

export const STATUS_INFO: Record<AppointmentStatus, StatusInfo> = {
  SCHEDULED: {
    icon: CalendarClock,
    block: 'bg-white text-slate-800',
    pill: 'bg-slate-100 text-slate-700',
    next: { to: 'CONFIRMED', label: 'Confirmar consulta' },
    others: [
      { to: 'CHECKED_IN', label: 'Paciente chegou' },
      { to: 'CANCELED', label: 'Cancelar', confirm: true },
      { to: 'NO_SHOW', label: 'Marcar falta', confirm: true },
    ],
  },
  CONFIRMED: {
    icon: CircleCheck,
    block: 'bg-green-50 text-green-900',
    pill: 'bg-green-100 text-green-800',
    next: { to: 'CHECKED_IN', label: 'Paciente chegou' },
    others: [
      { to: 'CANCELED', label: 'Cancelar', confirm: true },
      { to: 'NO_SHOW', label: 'Marcar falta', confirm: true },
    ],
  },
  CHECKED_IN: {
    icon: UserCheck,
    block: 'bg-sky-50 text-sky-900',
    pill: 'bg-sky-100 text-sky-800',
    next: { to: 'IN_PROGRESS', label: 'Iniciar atendimento' },
    others: [
      { to: 'CANCELED', label: 'Cancelar', confirm: true },
      { to: 'NO_SHOW', label: 'Marcar falta', confirm: true },
    ],
  },
  IN_PROGRESS: {
    icon: Activity,
    block: 'bg-sky-100 text-sky-950',
    pill: 'bg-sky-200 text-sky-900',
    next: { to: 'COMPLETED', label: 'Concluir atendimento' },
    others: [],
  },
  COMPLETED: {
    icon: CheckCheck,
    block: 'bg-slate-100 text-slate-600',
    pill: 'bg-slate-200 text-slate-700',
    others: [{ to: 'SCHEDULED', label: 'Reabrir como agendada' }],
  },
  CANCELED: {
    icon: XCircle,
    block: 'bg-red-50 text-red-800/80',
    pill: 'bg-red-100 text-red-800',
    others: [{ to: 'SCHEDULED', label: 'Reabrir como agendada' }],
  },
  NO_SHOW: {
    icon: UserX,
    block: 'bg-amber-50 text-amber-900/80',
    pill: 'bg-amber-100 text-amber-900',
    others: [{ to: 'SCHEDULED', label: 'Reabrir como agendada' }],
  },
};

/** Cancelada e falta saem do foco visual (e do cálculo de ocupação). */
export const isInactive = (s: AppointmentStatus) => s === 'CANCELED' || s === 'NO_SHOW';
