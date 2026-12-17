import type { Appointment } from '@/lib/api';

export interface Placed {
  appt: Appointment;
  /** Minutos desde 00:00 do dia da coluna. */
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

const MIN_SPAN = 20; // blocos curtos ainda precisam ser clicáveis

export const minutesOfDay = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};

/**
 * Distribui consultas que se sobrepõem em faixas lado a lado (como uma agenda de calendário):
 * cada grupo de consultas encadeadas por sobreposição divide a largura da coluna.
 */
export function placeAppointments(list: Appointment[]): Placed[] {
  const items = list
    .map((appt) => {
      const start = minutesOfDay(appt.startsAt);
      const end = Math.max(minutesOfDay(appt.endsAt), start + MIN_SPAN);
      return { appt, start, end, lane: 0, lanes: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const laneEnds: number[] = [];
  const flush = () => {
    const lanes = laneEnds.length || 1;
    for (const p of cluster) p.lanes = lanes;
    cluster = [];
    laneEnds.length = 0;
    clusterEnd = -1;
  };

  for (const it of items) {
    if (cluster.length && it.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = it.end;
    it.lane = lane;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return items;
}
