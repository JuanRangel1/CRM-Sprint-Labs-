import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Assinatura de webhook da Twilio: base64(HMAC-SHA1(authToken, url + params ordenados por chave, cada um "chave"+"valor")).
 * `url` precisa ser exatamente a configurada na Twilio (esquema, host e caminho).
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  return createHmac('sha1', authToken).update(data).digest('base64');
}

export function validTwilioSignature(authToken: string, url: string, params: Record<string, string>, header: string | undefined): boolean {
  if (!header) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const OPT_OUT = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'QUIT', 'END', 'PARAR', 'SAIR', 'DESCADASTRAR', 'CANCELAR LEMBRETES', 'NAO QUERO RECEBER']);

/** A mensagem inteira (sem acento, caixa ou pontuação final) precisa ser uma palavra de saída: "sair do plano" não conta. */
export function isOptOut(body: unknown): boolean {
  if (typeof body !== 'string') return false;
  const text = body
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return OPT_OUT.has(text);
}

/** "whatsapp:+5511999998888" | "+5511999998888" → "11999998888"; null se não for celular brasileiro. */
export function nationalMobile(from: unknown): string | null {
  if (typeof from !== 'string') return null;
  const digits = from.replace(/^whatsapp:/i, '').replace(/\D/g, '');
  const m = /^55(\d{2}9\d{8})$/.exec(digits);
  return m ? m[1] : null;
}
