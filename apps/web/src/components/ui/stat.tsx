import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const TONES = {
  primary: 'bg-teal-50 text-primary ring-teal-100',
  info: 'bg-sky-50 text-sky-700 ring-sky-100',
  warning: 'bg-amber-50 text-amber-700 ring-amber-100',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
};

/** Indicador do painel: rótulo, valor grande e uma linha de contexto. Com href, o cartão inteiro é um link. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'primary',
  href,
  loading,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
  href?: string;
  loading?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted sm:text-sm">{label}</p>
        {Icon && (
          <span aria-hidden className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1', TONES[tone])}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-3 h-9 w-16" />
          <Skeleton className="mt-2.5 h-3.5 w-28" />
        </>
      ) : (
        <>
          <p className="tnum mt-2 text-2xl font-bold sm:text-3xl tracking-tight">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
        </>
      )}
      {href && (
        <ArrowUpRight
          aria-hidden
          className="absolute bottom-4 right-4 hidden h-4 w-4 sm:block text-slate-300 transition-colors group-hover:text-primary"
        />
      )}
    </>
  );
  const base = 'relative block rounded-card border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5 ';
  if (!href) return <div className={base}>{body}</div>;
  return (
    <Link
      href={href}
      className={cn(base, 'group transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md')}
    >
      {body}
    </Link>
  );
}
