import { escapeHtml, formatWhen, oneLine, render } from './templates';

describe('templates', () => {
  it('reset de senha inclui o link no texto e no HTML e não vaza nada além disso', () => {
    const r = render({ kind: 'password-reset', to: 'a@b.com', link: 'https://app.exemplo.com/reset-password?token=abc_123-XYZ' });
    expect(r.text).toContain('https://app.exemplo.com/reset-password?token=abc_123-XYZ');
    expect(r.html).toContain('href="https://app.exemplo.com/reset-password?token=abc_123-XYZ"');
    expect(r.subject).toMatch(/senha/i);
  });

  it('escapa HTML em nomes vindos do usuário (sem injeção)', () => {
    const r = render({
      kind: 'appointment-reminder',
      to: 'p@x.com',
      patientName: '<script>alert(1)</script>',
      clinicName: 'Clínica "A" & Cia',
      professionalName: "Dra. <b>O'Neil</b>",
      startsAtIso: '2026-11-24T17:30:00Z',
      timeZone: 'America/Sao_Paulo',
    });
    expect(r.html).not.toContain('<script>');
    expect(r.html).not.toContain('<b>O');
    expect(r.html).toContain('&lt;script&gt;');
    expect(r.html).toContain('Clínica &quot;A&quot; &amp; Cia');
  });

  it('remove quebras de linha do assunto (injeção de cabeçalho)', () => {
    const r = render({ kind: 'user-invite', to: 'a@b.com', link: 'https://x.com/a', clinicName: 'Clínica\r\nBcc: atacante@x.com' });
    expect(r.subject).not.toMatch(/[\r\n]/);
    expect(oneLine('a\r\n\nb')).toBe('a b');
  });

  it('recusa links que não sejam http(s) (ex.: javascript:)', () => {
    for (const link of ['javascript:alert(1)', 'ftp://x.com/a', 'https://x.com/a b', '']) {
      expect(() => render({ kind: 'password-reset', to: 'a@b.com', link })).toThrow();
    }
  });

  it('formata data e hora no fuso da clínica', () => {
    const s = formatWhen('2026-11-24T17:30:00Z', 'America/Sao_Paulo');
    expect(s).toContain('24 de novembro de 2026');
    expect(s).toContain('14:30');
    // mesmo instante, outro fuso, outra hora
    expect(formatWhen('2026-11-24T17:30:00Z', 'UTC')).toContain('17:30');
    // virada de dia por causa do fuso
    expect(formatWhen('2026-11-25T02:00:00Z', 'America/Sao_Paulo')).toContain('24 de novembro');
  });

  it('data inválida falha em vez de enviar e-mail errado', () => {
    expect(() => formatWhen('não é data', 'UTC')).toThrow();
  });

  it('escapeHtml cobre os cinco caracteres perigosos', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('lembrete com link de confirmação', () => {
  const base = { kind: 'appointment-reminder' as const, to: 'm@x.com', patientName: 'Maria', clinicName: 'Sol', professionalName: 'Dr. João', startsAtIso: '2026-11-24T17:00:00Z', timeZone: 'America/Sao_Paulo' };

  it('inclui botão e texto com o link', () => {
    const m = render({ ...base, confirmUrl: 'https://app.exemplo.com/c/abc' });
    expect(m.text).toContain('https://app.exemplo.com/c/abc');
    expect(m.html).toContain('Confirmar ou cancelar');
  });

  it('sem link, ou com esquema perigoso, não inclui botão', () => {
    expect(render(base).html).not.toContain('Confirmar ou cancelar');
    const bad = render({ ...base, confirmUrl: 'javascript:alert(1)' });
    expect(bad.html).not.toContain('javascript:');
    expect(bad.text).not.toContain('javascript:');
  });
});

describe('template stock-expiry', () => {
  const job = {
    kind: 'stock-expiry' as const,
    to: 'a@b.com',
    clinicName: 'Clínica <Sol>\r\nBcc: x@y.com',
    expired: [{ itemName: 'Vacina <b>X</b>', lotCode: 'L"1', quantity: 4, unit: 'dose', expiresAt: '2026-11-20' }],
    expiring: [{ itemName: 'Gel', lotCode: 'G2', quantity: 10, unit: 'un', expiresAt: '2026-12-10' }],
    expiredTotal: 1,
    expiringTotal: 25,
    windowDays: 30,
    stockUrl: 'https://app.exemplo.com/stock',
  };
  it('lista vencidos e a vencer, com datas em dd/mm/aaaa e link', () => {
    const r = render(job);
    expect(r.text).toContain('Vacina <b>X</b> (lote L"1): 4 dose, validade 20/11/2026');
    expect(r.text).toContain('Gel (lote G2): 10 un, validade 10/12/2026');
    expect(r.text).toContain('... e mais 24');
    expect(r.text).toContain('https://app.exemplo.com/stock');
    expect(r.subject).toMatch(/1 vencido e 25 a vencer/);
  });
  it('escapa HTML e não permite quebra de linha no assunto', () => {
    const r = render(job);
    expect(r.html).not.toContain('<b>X</b>');
    expect(r.html).toContain('Vacina &lt;b&gt;X&lt;/b&gt;');
    expect(r.subject).not.toMatch(/[\r\n]/);
  });
  it('ignora link que não é http(s)', () => {
    const r = render({ ...job, stockUrl: 'javascript:alert(1)' });
    expect(r.html).not.toContain('javascript:');
    expect(r.text).not.toContain('javascript:');
  });
});
