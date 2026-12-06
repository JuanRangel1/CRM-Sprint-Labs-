import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, Appointment } from '@/lib/api';
import { isInactive } from '@/lib/appointment-status';
import { addDays, startOfDay } from '@/lib/dates';

/** Relógio do painel: renderiza de novo a cada minuto para "em 25 min" e "já passou" não ficarem velhos. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

const monday = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const ms = (iso: string) => new Date(iso).getTime();

export interface DayPoint {
  dia: string;
  data: string;
  atual: number;
  anterior: number;
  hoje: boolean;
}

export function useDashboardData(enabled: boolean) {
  const now = useNow();
  const today = startOfDay(new Date(now));
  const tomorrow = addDays(today, 1);
  const thisMonday = monday(today);
  const prevMonday = addDays(thisMonday, -7);
  const nextMonday = addDays(thisMonday, 7);
  // Um único pedido cobre a semana anterior, a atual e ao menos os 3 próximos dias.
  const to = nextMonday.getTime() > addDays(today, 3).getTime() ? nextMonday : addDays(today, 3);

  const query = useQuery({
    queryKey: ['appointments', 'dashboard', prevMonday.toISOString(), to.toISOString()],
    queryFn: () => api<Appointment[]>(`appointments?from=${prevMonday.toISOString()}&to=${to.toISOString()}`),
    enabled,
    refetchInterval: 120_000,
  });

  const derived = useMemo(() => {
    const all = query.data ?? [];
    const live = all.filter((a) => !isInactive(a.status));
    const within = (a: Appointment, from: Date, until: Date) => ms(a.startsAt) >= from.getTime() && ms(a.startsAt) < until.getTime();

    // Hoje (faltas contam como agendadas; canceladas não).
    const todayAll = all.filter((a) => a.status !== 'CANCELED' && within(a, today, tomorrow));
    const todayLive = todayAll.filter((a) => !isInactive(a.status));
    const hero = {
      total: todayAll.length,
      done: todayAll.filter((a) => a.status === 'COMPLETED').length,
      inClinic: todayAll.filter((a) => a.status === 'CHECKED_IN' || a.status === 'IN_PROGRESS').length,
      upcoming: todayAll.filter((a) => a.status === 'SCHEDULED' || a.status === 'CONFIRMED').length,
      noShow: todayAll.filter((a) => a.status === 'NO_SHOW').length,
    };

    // O que ainda vai acontecer.
    const remaining = todayLive
      .filter((a) => a.status !== 'COMPLETED' && ms(a.endsAt) > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const tomorrowList = live.filter((a) => within(a, tomorrow, addDays(tomorrow, 1))).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const next = remaining.find((a) => a.status !== 'IN_PROGRESS' && ms(a.startsAt) >= now - 15 * 60_000) ?? remaining[0];

    // Pendências: o que alguém da recepção precisa resolver.
    const waiting = todayLive.filter((a) => a.status === 'CHECKED_IN').length;
    const overdue = todayLive.filter((a) => ms(a.endsAt) < now && a.status !== 'COMPLETED').length;
    const todayToConfirm = todayLive.filter((a) => a.status === 'SCHEDULED' && ms(a.endsAt) > now).length;
    const tomorrowToConfirm = tomorrowList.filter((a) => a.status === 'SCHEDULED').length;
    const toConfirmWeek = live.filter((a) => a.status === 'SCHEDULED' && ms(a.endsAt) > now && ms(a.startsAt) < nextMonday.getTime()).length;

    // Semana atual × anterior (segunda a domingo).
    const week: DayPoint[] = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(thisMonday, i);
      const before = addDays(prevMonday, i);
      return {
        dia: day.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
        data: day.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }),
        atual: live.filter((a) => within(a, day, addDays(day, 1))).length,
        anterior: live.filter((a) => within(a, before, addDays(before, 1))).length,
        hoje: day.getTime() === today.getTime(),
      };
    });

    // Carga de hoje por profissional.
    const byProf = new Map<string, { id: string; name: string; specialty: string; color: string | null; n: number; minutes: number }>();
    for (const a of todayLive) {
      const p = a.professional;
      const row = byProf.get(p.id) ?? { id: p.id, name: p.name, specialty: p.specialty, color: p.color, n: 0, minutes: 0 };
      row.n += 1;
      row.minutes += Math.max(0, Math.round((ms(a.endsAt) - ms(a.startsAt)) / 60_000));
      byProf.set(p.id, row);
    }
    const load = [...byProf.values()].sort((a, b) => b.minutes - a.minutes);

    return { hero, remaining, tomorrowList, next, waiting, overdue, todayToConfirm, tomorrowToConfirm, toConfirmWeek, week, load };
  }, [query.data, now, today, tomorrow, thisMonday, prevMonday, nextMonday]);

  return { query, now, ...derived };
}
