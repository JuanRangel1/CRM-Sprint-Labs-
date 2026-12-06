import { isMessageJob, toE164BR, type MailJob, type MessageJob } from '@crmclinicas/types';
import { UnrecoverableError } from 'bullmq';
import { loadEnv } from './env';
import { TwilioMessenger } from './messenger';
import { ReminderCandidate, ReminderStore, scanReminders, shouldRemind } from './reminders';
import { formatShortWhen, renderMessage } from './templates';

describe('toE164BR', () => {
  it.each([
    ['(11) 99999-8888', '+5511999998888'],
    ['11999998888', '+5511999998888'],
    ['+55 11 99999-8888', '+5511999998888'],
    ['55 (21) 98765-4321', '+5521987654321'],
    ['0055 11 99999 8888', '+5511999998888'],
  ])('aceita %s', (input, out) => expect(toE164BR(input)).toBe(out));

  it.each([
    ['fixo com DDD', '(11) 3333-4444'],
    ['sem o 9 inicial', '(11) 8888-7777'],
    ['sem DDD', '99999-8888'],
    ['DDD zerado', '(01) 99999-8888'],
    ['curto', '1199'],
    ['letras', 'abc'],
    ['vazio', ''],
    ['internacional', '+1 415 555 2671'],
    ['longo demais', '55 11 99999 88889'],
  ])('recusa %s', (_n, input) => expect(toE164BR(input)).toBeNull());

  it('null e undefined viram null', () => {
    expect(toE164BR(null)).toBeNull();
    expect(toE164BR(undefined)).toBeNull();
  });
});

describe('isMessageJob', () => {
  const ok: MessageJob = { kind: 'appointment-reminder', to: '+5511999998888', channel: 'sms', patientName: 'M', clinicName: 'C', professionalName: 'P', startsAtIso: '2026-11-24T17:30:00Z', timeZone: 'America/Sao_Paulo' };
  it('aceita o válido e recusa malformados', () => {
    expect(isMessageJob(ok)).toBe(true);
    expect(isMessageJob({ ...ok, to: '11999998888' })).toBe(false);
    expect(isMessageJob({ ...ok, channel: 'fax' })).toBe(false);
    expect(isMessageJob({ ...ok, to: '+55; DROP' })).toBe(false);
    expect(isMessageJob({ ...ok, clinicName: '' })).toBe(false);
    expect(isMessageJob(null)).toBe(false);
  });
});

describe('renderMessage', () => {
  const job: MessageJob = { kind: 'appointment-reminder', to: '+5511999998888', channel: 'sms', patientName: 'Maria da Silva\r\nSpam', clinicName: 'Clínica Sol', professionalName: 'Dr. João', startsAtIso: '2026-11-24T17:30:00Z', timeZone: 'America/Sao_Paulo', confirmUrl: 'https://app.exemplo.com/c/abc.def' };
  it('usa só o primeiro nome, horário local curto e o link', () => {
    const { body, variables } = renderMessage(job);
    expect(body).toContain('Clínica Sol: Maria,');
    expect(body).not.toContain('Silva');
    expect(body).toContain('14:30');
    expect(body).toContain('https://app.exemplo.com/c/abc.def');
    expect(body).not.toMatch(/[\r\n]/);
    expect(variables).toEqual(['Maria', 'Dr. João', formatShortWhen(job.startsAtIso, job.timeZone), 'Clínica Sol', 'https://app.exemplo.com/c/abc.def']);
  });
  it('sem link válido não inclui o trecho do link', () => {
    expect(renderMessage({ ...job, confirmUrl: undefined }).body).not.toContain('Confirmar ou cancelar');
    expect(renderMessage({ ...job, confirmUrl: 'javascript:alert(1)' }).body).not.toContain('javascript:');
    expect(renderMessage({ ...job, confirmUrl: undefined }).variables[4]).toBe('-');
  });
  it('cabe em 2 segmentos de SMS com acentos (UCS-2, 134 caracteres por segmento)', () => {
    expect(renderMessage(job).body.length).toBeLessThanOrEqual(268);
  });
});

describe('TwilioMessenger', () => {
  const cfg = { accountSid: 'ACxxxxxxxx', authToken: 'tok', from: '+15005550006' };
  const msg = { to: '+5511999998888', channel: 'sms' as const, body: 'Olá Maria', templateVariables: ['Maria', 'Dr. João', 'ter. 24/11 às 14:30', 'Sol', '-'] };
  const mk = (status: number, json: unknown = {}) => {
    const calls: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] = [];
    const fetchFn = jest.fn(async (url: string, init: never) => {
      calls.push({ url, init });
      return { ok: status >= 200 && status < 300, status, json: async () => json };
    });
    return { fetchFn, calls };
  };

  it('SMS: POST autenticado, To/From/Body em form', async () => {
    const { fetchFn, calls } = mk(201);
    await new TwilioMessenger(cfg, fetchFn as never).send(msg);
    expect(calls[0].url).toBe('https://api.twilio.com/2010-04-01/Accounts/ACxxxxxxxx/Messages.json');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers.Authorization).toBe(`Basic ${Buffer.from('ACxxxxxxxx:tok').toString('base64')}`);
    const form = new URLSearchParams(calls[0].init.body);
    expect(Object.fromEntries(form)).toEqual({ To: '+5511999998888', From: '+15005550006', Body: 'Olá Maria' });
  });

  it('SMS com Messaging Service SID usa MessagingServiceSid em vez de From', async () => {
    const { fetchFn, calls } = mk(201);
    await new TwilioMessenger({ ...cfg, from: 'MGabc123' }, fetchFn as never).send(msg);
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('MessagingServiceSid')).toBe('MGabc123');
    expect(form.has('From')).toBe(false);
  });

  it('WhatsApp: prefixo whatsapp: em To e From; texto livre sem template', async () => {
    const { fetchFn, calls } = mk(201);
    await new TwilioMessenger(cfg, fetchFn as never).send({ ...msg, channel: 'whatsapp' });
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('To')).toBe('whatsapp:+5511999998888');
    expect(form.get('From')).toBe('whatsapp:+15005550006');
    expect(form.get('Body')).toBe('Olá Maria');
  });

  it('WhatsApp com template aprovado: ContentSid e variáveis 1..5, sem Body', async () => {
    const { fetchFn, calls } = mk(201);
    await new TwilioMessenger({ ...cfg, whatsappContentSid: 'HXabc' }, fetchFn as never).send({ ...msg, channel: 'whatsapp' });
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('ContentSid')).toBe('HXabc');
    expect(JSON.parse(form.get('ContentVariables') as string)).toEqual({ 1: 'Maria', 2: 'Dr. João', 3: 'ter. 24/11 às 14:30', 4: 'Sol', 5: '-' });
    expect(form.has('Body')).toBe(false);
  });

  it('erro 4xx (número inválido) é definitivo e não vaza o texto da mensagem', async () => {
    const { fetchFn } = mk(400, { code: 21211, message: 'Invalid To' });
    const err = await new TwilioMessenger(cfg, fetchFn as never).send(msg).catch((e) => e);
    expect(err).toBeInstanceOf(UnrecoverableError);
    expect(err.message).toBe('Provedor de mensagens recusou: HTTP 400 (código 21211)');
    expect(err.message).not.toContain('Maria');
  });

  it('429 e 5xx são temporários (a fila tenta de novo)', async () => {
    for (const status of [429, 500, 503]) {
      const err = await new TwilioMessenger(cfg, mk(status).fetchFn as never).send(msg).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(UnrecoverableError);
    }
  });

  it('falha de rede é temporária e a mensagem de erro não carrega a URL nem as credenciais', async () => {
    const fetchFn = jest.fn().mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED https://api.twilio.com ACxxxxxxxx:tok'), { name: 'TypeError' }));
    const err = await new TwilioMessenger(cfg, fetchFn as never).send(msg).catch((e) => e);
    expect(err).not.toBeInstanceOf(UnrecoverableError);
    expect(err.message).not.toContain('tok');
    expect(err.message).not.toContain('ACxxxxxxxx');
  });
});

describe('env de mensagens', () => {
  const keep = { ...process.env };
  afterEach(() => {
    process.env = { ...keep };
  });
  const base = () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    delete process.env.MESSAGING_CHANNEL;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM;
  };
  it('desligado por padrão', () => {
    base();
    expect(loadEnv()).toMatchObject({ messageChannel: null, twilio: null });
  });
  it('canal inválido derruba o boot', () => {
    base();
    process.env.MESSAGING_CHANNEL = 'telegram';
    expect(() => loadEnv()).toThrow(/MESSAGING_CHANNEL/);
  });
  it('em produção, canal sem credenciais não sobe', () => {
    base();
    process.env.NODE_ENV = 'production';
    process.env.SMTP_HOST = 'smtp.x.com';
    process.env.MESSAGING_CHANNEL = 'sms';
    expect(() => loadEnv()).toThrow(/TWILIO/);
  });
  it('com credenciais, lê tudo', () => {
    base();
    process.env.MESSAGING_CHANNEL = 'whatsapp';
    process.env.TWILIO_ACCOUNT_SID = 'AC1';
    process.env.TWILIO_AUTH_TOKEN = 't';
    process.env.TWILIO_FROM = '+15005550006';
    process.env.TWILIO_WHATSAPP_CONTENT_SID = 'HX1';
    expect(loadEnv()).toMatchObject({ messageChannel: 'whatsapp', twilio: { accountSid: 'AC1', from: '+15005550006', whatsappContentSid: 'HX1' } });
  });
});

// --- varredura com os dois canais ------------------------------------------
const NOW = new Date('2026-11-23T12:00:00Z');
const cand = (p: Partial<ReminderCandidate> = {}): ReminderCandidate => ({
  id: 'a1',
  clinicId: '11111111-1111-4111-8111-111111111111',
  status: 'SCHEDULED',
  startsAt: new Date(NOW.getTime() + 20 * 3_600_000),
  reminderSentAt: null,
  patientName: 'Maria',
  patientEmail: 'maria@example.com',
  patientPhone: '(11) 99999-8888',
  messagingConsent: true,
  professionalName: 'Dr. João',
  clinicName: 'Clínica Sol',
  timeZone: 'America/Sao_Paulo',
  ...p,
});
class Store implements ReminderStore {
  claimed = new Set<string>();
  released: string[] = [];
  hashes: (string | undefined)[] = [];
  constructor(private rows: ReminderCandidate[]) {}
  async findCandidates() {
    return this.rows;
  }
  async claim(id: string, _a: Date, hash?: string) {
    if (this.claimed.has(id)) return false;
    this.claimed.add(id);
    this.hashes.push(hash);
    return true;
  }
  async release(id: string) {
    this.claimed.delete(id);
    this.released.push(id);
  }
}

describe('shouldRemind com mensagens', () => {
  it('só e-mail: comportamento de sempre', () => {
    expect(shouldRemind(cand({ patientPhone: null }), NOW)).toBe(true);
    expect(shouldRemind(cand({ patientEmail: null }), NOW)).toBe(false); // canal desligado: sem e-mail, sem lembrete
  });
  it('sem e-mail, só com canal ligado, consentimento e celular válido', () => {
    const noMail = { patientEmail: null };
    expect(shouldRemind(cand(noMail), NOW, { messaging: true })).toBe(true);
    expect(shouldRemind(cand({ ...noMail, messagingConsent: false }), NOW, { messaging: true })).toBe(false);
    expect(shouldRemind(cand({ ...noMail, patientPhone: '(11) 3333-4444' }), NOW, { messaging: true })).toBe(false);
    expect(shouldRemind(cand({ ...noMail, patientPhone: null }), NOW, { messaging: true })).toBe(false);
  });
});

describe('scanReminders com SMS/WhatsApp', () => {
  const run = async (rows: ReminderCandidate[], opts: { channel?: 'sms' | 'whatsapp'; failMail?: boolean; failMsg?: boolean } = {}) => {
    const mails: MailJob[] = [];
    const msgs: MessageJob[] = [];
    const store = new Store(rows);
    const result = await scanReminders(
      store,
      async (j) => {
        if (opts.failMail) throw new Error('fila');
        mails.push(j);
      },
      NOW,
      {
        webUrl: 'https://app.exemplo.com',
        ...(opts.channel
          ? {
              messageChannel: opts.channel,
              enqueueMessage: async (j: MessageJob) => {
                if (opts.failMsg) throw new Error('fila');
                msgs.push(j);
              },
            }
          : {}),
      },
    );
    return { mails, msgs, store, result };
  };

  it('paciente com e-mail e celular autorizado recebe os dois, com o MESMO link de confirmação', async () => {
    const { mails, msgs, store, result } = await run([cand()], { channel: 'sms' });
    expect(result).toMatchObject({ queued: 1, failed: 0 });
    expect(mails).toHaveLength(1);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ to: '+5511999998888', channel: 'sms', patientName: 'Maria' });
    expect((mails[0] as { confirmUrl?: string }).confirmUrl).toBe(msgs[0].confirmUrl);
    expect(store.hashes).toHaveLength(1); // um token por consulta, uma reivindicação
  });

  it('sem consentimento, só e-mail; sem canal configurado, só e-mail', async () => {
    const a = await run([cand({ messagingConsent: false })], { channel: 'sms' });
    expect([a.mails.length, a.msgs.length]).toEqual([1, 0]);
    const b = await run([cand()]);
    expect([b.mails.length, b.msgs.length]).toEqual([1, 0]);
  });

  it('paciente só com celular autorizado recebe só a mensagem', async () => {
    const { mails, msgs, result } = await run([cand({ patientEmail: null })], { channel: 'whatsapp' });
    expect([mails.length, msgs.length, result.queued]).toEqual([0, 1, 1]);
    expect(msgs[0].channel).toBe('whatsapp');
  });

  it('se um canal falha e o outro saiu, mantém a marca (sem duplicar) e conta a falha', async () => {
    const { mails, msgs, store, result } = await run([cand()], { channel: 'sms', failMsg: true });
    expect([mails.length, msgs.length]).toEqual([1, 0]);
    expect(store.released).toEqual([]);
    expect(result).toMatchObject({ queued: 1, failed: 1 });
  });

  it('se nenhum canal saiu, devolve a marca para tentar na próxima varredura', async () => {
    const { store, result } = await run([cand()], { channel: 'sms', failMail: true, failMsg: true });
    expect(store.released).toEqual(['a1']);
    expect(result).toMatchObject({ queued: 0, failed: 1 });
  });

  it('segunda varredura não repete (reivindicação atômica)', async () => {
    const rows = [cand()];
    const store = new Store(rows);
    const mails: MailJob[] = [];
    const msgs: MessageJob[] = [];
    const opts = { messageChannel: 'sms' as const, enqueueMessage: async (j: MessageJob) => void msgs.push(j) };
    await scanReminders(store, async (j) => void mails.push(j), NOW, opts);
    await scanReminders(store, async (j) => void mails.push(j), NOW, opts);
    expect([mails.length, msgs.length]).toEqual([1, 1]);
  });
});
