import { isOptOut, nationalMobile, twilioSignature, validTwilioSignature } from './twilio';

describe('twilio webhook helpers', () => {
  it('bate com HMAC-SHA1 calculado de forma independente (openssl)', () => {
    const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
    const sig = twilioSignature('12345', 'https://mycompany.com/myapp.php?foo=1&bar=2', params);
    expect(sig).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
  });

  it('valida só a assinatura correta', () => {
    const p = { Body: 'SAIR', From: 'whatsapp:+5511999998888' };
    const sig = twilioSignature('tok', 'https://x.test/hook', p);
    expect(validTwilioSignature('tok', 'https://x.test/hook', p, sig)).toBe(true);
    expect(validTwilioSignature('tok', 'https://x.test/hook', { ...p, Body: 'oi' }, sig)).toBe(false);
    expect(validTwilioSignature('outro', 'https://x.test/hook', p, sig)).toBe(false);
    expect(validTwilioSignature('tok', 'https://x.test/hook', p, undefined)).toBe(false);
    expect(validTwilioSignature('tok', 'https://x.test/hook', p, 'curto')).toBe(false);
  });

  it('reconhece pedidos de saída sem acento, caixa ou pontuação, e só a mensagem inteira', () => {
    for (const t of ['SAIR', ' sair ', 'Parar.', 'stop', 'Não quero receber', 'Descadastrar!']) expect(isOptOut(t)).toBe(true);
    for (const t of ['sair do plano', 'quero marcar consulta', '', 'ok', 'cancelar']) expect(isOptOut(t)).toBe(false);
    expect(isOptOut(undefined)).toBe(false);
  });

  it('extrai o celular nacional e rejeita fixo ou estrangeiro', () => {
    expect(nationalMobile('whatsapp:+5511999998888')).toBe('11999998888');
    expect(nationalMobile('+5521987654321')).toBe('21987654321');
    expect(nationalMobile('+551133334444')).toBeNull();
    expect(nationalMobile('+12349013030')).toBeNull();
    expect(nationalMobile(undefined)).toBeNull();
  });
});
