import { BellRing, ChevronRight, CircleCheck, Clock3, DoorOpen, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface Step {
  key: string;
  icon: LucideIcon;
  tone: string;
  n: number;
  one: string;
  many: string;
  hint: string;
}

/** O que alguém da equipe precisa resolver agora. Some quando não há pendência. */
export function NextSteps({
  waiting,
  overdue,
  todayToConfirm,
  tomorrowToConfirm,
  loading,
}: {
  waiting: number;
  overdue: number;
  todayToConfirm: number;
  tomorrowToConfirm: number;
  loading: boolean;
}) {
  const steps: Step[] = [
    { key: 'waiting', icon: DoorOpen, tone: 'bg-sky-50 text-sky-700 ring-sky-100', n: waiting, one: 'paciente aguardando na recepção', many: 'pacientes aguardando na recepção', hint: 'Iniciar o atendimento' },
    { key: 'overdue', icon: Clock3, tone: 'bg-red-50 text-red-700 ring-red-100', n: overdue, one: 'consulta de hoje sem desfecho', many: 'consultas de hoje sem desfecho', hint: 'Concluir ou marcar falta' },
    { key: 'today', icon: BellRing, tone: 'bg-amber-50 text-amber-700 ring-amber-100', n: todayToConfirm, one: 'consulta de hoje sem confirmação', many: 'consultas de hoje sem confirmação', hint: 'Confirmar com o paciente' },
    { key: 'tomorrow', icon: BellRing, tone: 'bg-amber-50 text-amber-700 ring-amber-100', n: tomorrowToConfirm, one: 'consulta de amanhã sem confirmação', many: 'consultas de amanhã sem confirmação', hint: 'Confirmar com antecedência' },
  ].filter((s) => s.n > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Próximos passos</CardTitle>
        <p className="text-sm text-muted">O que precisa de atenção agora</p>
      </CardHeader>
      {loading ? (
        <div role="status" aria-label="Carregando" className="space-y-3 p-5">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : steps.length === 0 ? (
        <div className="flex items-center gap-3 px-5 py-8">
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-primary ring-1 ring-teal-100">
            <CircleCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="font-medium">Tudo em dia</p>
            <p className="text-sm text-muted">Nenhuma pendência na agenda.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y">
          {steps.map(({ key, icon: Icon, tone, n, one, many, hint }) => (
            <li key={key}>
              <Link href="/agenda" className="group flex items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-slate-50">
                <span aria-hidden className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1', tone)}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    <span className="tnum font-bold">{n}</span> {n === 1 ? one : many}
                  </span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
