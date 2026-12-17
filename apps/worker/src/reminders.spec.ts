import { hashConfirmationToken, parseConfirmationToken, type MailJob } from '@crmclinicas/types';
import { ReminderCandidate, ReminderStore, scanReminders, shouldRemind } from './reminders';

const NOW = new Date('2026-11-23T12:00:00Z');
const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

const cand = (p: Partial<ReminderCandidate> = {}): ReminderCandidate => ({
  id: 'a1',
  clinicId: '11111111-1111-4111-8111-111111111111',
  status: 'SCHEDULED',
  startsAt: inHours(20),
  reminderSentAt: null,
  patientName: 'Maria',
  patientEmail: 'maria@example.com',
  professionalName: 'Dr. João',
  clinicName: 'Clínica Sol',
  timeZone: 'America/Sao_Paulo',
  ...p,
});

class FakeStore implements ReminderStore {
  claimed = new Set<string>();
  hashes = new Map<string, string | undefined>();
  released: string[] = [];
  constructor(private rows: ReminderCandidate[]) {}
  async findCandidates() {
    return this.rows;
  }
  async claim(id: string, _at: Date, hash?: string) {
    if (this.claimed.has(id)) return false;
    this.claimed.add(id);
    this.hashes.set(id, hash);
    return true;
  }
  async release(id: string) {
    this.claimed.delete(id);
    this.released.push(id);
  }
}

describe('shouldRemind', () => {
  it('lembra entre 2h e 24h antes', () => {
    expect(shouldRemind(cand({ startsAt: inHours(24) }), NOW)).toBe(true);
    expect(shouldRemind(cand({ startsAt: inHours(2) }), NOW)).toBe(true);
    expect(shouldRemind(cand({ startsAt: inHours(24.01) }), NOW)).toBe(false);
    expect(shouldRemind(cand({ startsAt: inHours(1.9) }), NOW)).toBe(false);
    expect(shouldRemind(cand({ startsAt: inHours(-1) }), NOW)).toBe(false);
  });

  it('só para agendados/confirmados, sem lembrete anterior e com e-mail válido', () => {
    expect(shouldRemind(cand({ status: 'CONFIRMED' }), NOW)).toBe(true);
    for (const status of ['CANCELED', 'NO_SHOW', 'COMPLETED', 'CHECKED_IN']) {
      expect(shouldRemind(cand({ status }), NOW)).toBe(false);
    }
    expect(shouldRemind(cand({ reminderSentAt: NOW }), NOW)).toBe(false);
    expect(shouldRemind(cand({ patientEmail: null }), NOW)).toBe(false);
    expect(shouldRemind(cand({ patientEmail: 'sem-arroba' }), NOW)).toBe(false);
  });
});

describe('scanReminders', () => {
  it('enfileira um e-mail por consulta elegível, com os dados certos', async () => {
    const jobs: MailJob[] = [];
    const store = new FakeStore([cand(), cand({ id: 'a2', patientEmail: null }), cand({ id: 'a3', status: 'CANCELED' })]);
    const r = await scanReminders(store, async (j) => void jobs.push(j), NOW);
    expect(r).toEqual({ queued: 1, skipped: 2, failed: 0 });
    expect(jobs).toEqual([
      {
        kind: 'appointment-reminder',
        to: 'maria@example.com',
        patientName: 'Maria',
        clinicName: 'Clínica Sol',
        professionalName: 'Dr. João',
        startsAtIso: inHours(20).toISOString(),
        timeZone: 'America/Sao_Paulo',
      },
    ]);
  });

  it('duas varreduras simultâneas não duplicam o lembrete (reivindicação atômica)', async () => {
    const jobs: MailJob[] = [];
    const store = new FakeStore([cand()]);
    const enqueue = async (j: MailJob) => void jobs.push(j);
    const [r1, r2] = await Promise.all([scanReminders(store, enqueue, NOW), scanReminders(store, enqueue, NOW)]);
    expect(jobs).toHaveLength(1);
    expect(r1.queued + r2.queued).toBe(1);
  });

  it('se a fila falha, desfaz a marca para tentar de novo na próxima varredura', async () => {
    const store = new FakeStore([cand()]);
    const r = await scanReminders(
      store,
      async () => {
        throw new Error('redis fora do ar');
      },
      NOW,
    );
    expect(r).toEqual({ queued: 0, skipped: 0, failed: 1 });
    expect(store.released).toEqual(['a1']);
    expect(store.claimed.has('a1')).toBe(false);

    const jobs: MailJob[] = [];
    const retry = await scanReminders(store, async (j) => void jobs.push(j), NOW);
    expect(retry.queued).toBe(1);
  });

  it('uma falha não impede as demais consultas', async () => {
    const jobs: MailJob[] = [];
    const store = new FakeStore([cand({ id: 'x1' }), cand({ id: 'x2' })]);
    let n = 0;
    const r = await scanReminders(
      store,
      async (j) => {
        if (n++ === 0) throw new Error('falha só na primeira');
        jobs.push(j);
      },
      NOW,
    );
    expect(r).toEqual({ queued: 1, skipped: 0, failed: 1 });
    expect(jobs).toHaveLength(1);
  });
});

describe('link de confirmação', () => {
  it('com webUrl: gera token da clínica, grava só o hash e põe o link no job', async () => {
    const store = new FakeStore([cand()]);
    const jobs: MailJob[] = [];
    await scanReminders(store, async (j) => void jobs.push(j), NOW, { webUrl: 'https://app.exemplo.com/' });
    const job = jobs[0] as Extract<MailJob, { kind: 'appointment-reminder' }>;
    expect(job.confirmUrl).toMatch(/^https:\/\/app\.exemplo\.com\/c\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
    const token = job.confirmUrl!.split('/c/')[1];
    expect(parseConfirmationToken(token)).toEqual({ clinicId: '11111111-1111-4111-8111-111111111111' });
    expect(store.hashes.get('a1')).toBe(hashConfirmationToken(token));
    expect(store.hashes.get('a1')).not.toContain(token); // o token em claro nunca vai ao banco
  });

  it('sem webUrl: lembrete sai sem link e sem hash', async () => {
    const store = new FakeStore([cand()]);
    const jobs: MailJob[] = [];
    await scanReminders(store, async (j) => void jobs.push(j), NOW);
    expect((jobs[0] as { confirmUrl?: string }).confirmUrl).toBeUndefined();
    expect(store.hashes.get('a1')).toBeUndefined();
  });

  it('cada consulta recebe um token diferente', async () => {
    const store = new FakeStore([cand({ id: 'a1' }), cand({ id: 'a2' })]);
    await scanReminders(store, async () => undefined, NOW, { webUrl: 'https://x.com' });
    expect(store.hashes.get('a1')).not.toBe(store.hashes.get('a2'));
  });

  it('token malformado ou de outro formato não é aceito', () => {
    for (const t of ['', 'abc', 'x.y', '11111111-1111-4111-8111-111111111111.curto', '11111111-1111-4111-8111-111111111111.' + 'a'.repeat(44)]) {
      expect(parseConfirmationToken(t)).toBeNull();
    }
  });
});
