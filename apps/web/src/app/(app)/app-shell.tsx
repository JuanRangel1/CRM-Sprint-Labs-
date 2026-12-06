'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, HeartHandshake, LayoutDashboard, LogOut, Package, Receipt, ScrollText, ShieldCheck, Sparkles, UserRound, Users, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Brand } from '@/components/brand';
import { PlanBanner } from '@/components/plan-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ROLE_LABEL } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { cn } from '@/lib/utils';

const GROUPS = [
  {
    label: 'Atendimento',
    items: [
      { href: '/dashboard', label: 'Painel', icon: LayoutDashboard, permission: 'clinic:read' },
      { href: '/agenda', label: 'Agenda', icon: CalendarDays, permission: 'appointments:read' },
      { href: '/patients', label: 'Pacientes', icon: Users, permission: 'patients:read' },
      { href: '/professionals', label: 'Profissionais', icon: UserRound, permission: 'professionals:read' },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { href: '/insurances', label: 'Convênios', icon: HeartHandshake, permission: 'insurances:read' },
      { href: '/stock', label: 'Estoque', icon: Package, permission: 'stock:read' },
      { href: '/finance', label: 'Financeiro', icon: Wallet, permission: 'finance:read' },
      { href: '/billing', label: 'Faturamento', icon: Receipt, permission: 'finance:read' },
    ],
  },
  {
    label: 'Administração',
    items: [
      { href: '/team', label: 'Equipe', icon: ShieldCheck, permission: 'users:read' },
      { href: '/audit', label: 'Auditoria', icon: ScrollText, permission: 'audit:read' },
      { href: '/plan', label: 'Plano', icon: Sparkles, permission: 'clinic:manage' },
    ],
  },
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row" role="status" aria-label="Carregando">
      <div className="hidden w-64 shrink-0 space-y-3 border-r bg-card p-5 md:block">
        <Skeleton className="h-9 w-40" />
        <div className="space-y-2 pt-6">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1">
        <Skeleton className="h-14 w-full rounded-none" />
        <div className="space-y-4 p-8">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me, error, isPending } = useMe();

  useEffect(() => {
    if (error && 'status' in error && error.status === 401) router.replace('/login');
  }, [error, router]);

  async function logout() {
    await api('auth/logout', { method: 'POST' }).catch(() => undefined);
    queryClient.clear();
    router.replace('/login');
  }

  if (isPending) return <ShellSkeleton />;
  if (!me) return null;

  const allowed = new Set(me.permissions);
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => allowed.has(i.permission)) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <a
        href="#conteudo"
        className="sr-only z-[60] rounded-lg bg-card px-4 py-2 text-sm font-semibold text-primary shadow-lg focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Ir para o conteúdo
      </a>
      <aside className="border-b bg-card md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0">
        <div className="px-5 py-4 md:py-6">
          <Brand />
        </div>
        <nav aria-label="Principal" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:gap-0 md:px-3 md:pb-6">
          {groups.map((group, gi) => (
            <div key={group.label} className={cn('flex gap-1 md:flex-col', gi > 0 && 'md:mt-6')}>
              <p className="hidden px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted md:block">
                {group.label}
              </p>
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                      active ? 'bg-teal-50 text-primary-hover' : 'text-slate-600 hover:bg-slate-100 hover:text-foreground',
                    )}
                  >
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-[3px] rounded-full bg-primary md:block" />}
                    <Icon aria-hidden className={cn('h-4 w-4', active ? 'text-primary' : 'text-slate-400')} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-card/90 px-5 py-2.5 backdrop-blur md:px-8">
          <Link href="/account" aria-label="Minha conta" className="flex min-w-0 items-center gap-3 rounded-lg py-1 pr-2 transition-opacity hover:opacity-80">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-primary-hover ring-1 ring-teal-100">
              {initials(me.name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">{me.name}</span>
              <span className="block truncate text-xs text-muted">
                {me.clinic?.name ?? 'Plataforma'} · {ROLE_LABEL[me.role] ?? me.role}
              </span>
            </span>
          </Link>
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut aria-hidden className="h-4 w-4" />
            Sair
          </Button>
        </header>
        {me.clinic && allowed.has('clinic:read') && <PlanBanner canManage={allowed.has('clinic:manage')} />}
        <main id="conteudo" tabIndex={-1} className="flex-1 p-5 outline-none md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
