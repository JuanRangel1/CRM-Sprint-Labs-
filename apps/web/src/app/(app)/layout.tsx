import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/server/session';
import { AppShell } from './app-shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Barreira de navegação: sem nenhum cookie de sessão, vai para o login.
  // (A validade real é checada pela API a cada chamada; isto só evita tela vazia.)
  const store = await cookies();
  if (!store.get(ACCESS_COOKIE) && !store.get(REFRESH_COOKIE)) redirect('/login');
  return <AppShell>{children}</AppShell>;
}
