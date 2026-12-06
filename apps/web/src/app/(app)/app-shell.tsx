'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, HeartHandshake, LayoutDashboard, LogOut, Package, Receipt, ScrollText, ShieldCheck, Sparkles, Stethoscope, UserRound, Users, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { PlanBanner } from '@/components/plan-banner';
import { api, ROLE_LABEL } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/dashboard', label: 'Painel', icon: LayoutDashboard, permission: 'clinic:read' },
  { href: '/agenda', label: 'Agenda', icon: CalendarDays, permission: 'appointments:read' },
  { href: '/patients', label: 'Pacientes', icon: Users, permission: 'patients:read' },
  { href: '/professionals', label: 'Profissionais', icon: UserRound, permission: 'professionals:read' },
  { href: '/insurances', label: 'Convênios', icon: HeartHandshake, permission: 'insurances:read' },
  { href: '/stock', label: 'Estoque', icon: Package, permission: 'stock:read' },
  { href: '/finance', label: 'Financeiro', icon: Wallet, permission: 'finance:read' },
  { href: '/billing', label: 'Faturamento', icon: Receipt, permission: 'finance:read' },
  { href: '/team', label: 'Equipe', icon: ShieldCheck, permission: 'users:read' },
  { href: '/audit', label: 'Auditoria', icon: ScrollText, permission: 'audit:read' },
  { href: '/plan', label: 'Plano', icon: Sparkles, permission: 'clinic:manage' },
];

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

  if (isPending) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Carregando…</div>;
  }
  if (!me) return null;

  const allowed = new Set(me.permissions);
  const items = NAV.filter((i) => allowed.has(i.permission));

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b bg-card md:min-h-screen md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center gap-2 px-5 py-4 text-primary">
          <Stethoscope aria-hidden className="h-6 w-6" />
          <span className="font-bold tracking-tight">CRMCLINICAS</span>
        </div>
        <nav aria-label="Principal" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap',
                  active ? 'bg-teal-50 text-primary' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <Icon aria-hidden className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b bg-card px-5 py-3">
          <Link href="/account" aria-label="Minha conta" className="min-w-0 rounded-lg hover:opacity-80">
            <p className="truncate text-sm font-semibold">{me.clinic?.name ?? 'Plataforma'}</p>
            <p className="truncate text-xs text-muted">
              {me.name} · {ROLE_LABEL[me.role] ?? me.role}
            </p>
          </Link>
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut aria-hidden className="h-4 w-4" />
            Sair
          </Button>
        </header>
        {me.clinic && allowed.has('clinic:read') && <PlanBanner canManage={allowed.has('clinic:manage')} />}
        <main className="flex-1 p-5 md:p-8">{children}</main>
      </div>
    </div>
  );
}
