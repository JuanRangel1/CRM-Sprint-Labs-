/**
 * Dinheiro sempre em CENTAVOS inteiros. A conversão do texto digitado é feita
 * por manipulação de string (nunca parseFloat), para não haver erro de
 * ponto flutuante (ex.: 0,1 + 0,2).
 */

/** "1.234,56" | "1234,56" | "1234.56" | "150" → centavos; null se inválido. */
export function parseMoneyToCents(input: string): number | null {
  let s = input.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return null;

  const hasComma = s.includes(',');
  if (hasComma) {
    s = s.replace(/\./g, '').replace(',', '.'); // vírgula decimal, ponto de milhar
  } else if ((s.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(s)) {
    s = s.replace(/\./g, ''); // "1.234" ou "1.234.567" → milhar
  }

  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatCents(cents: number): string {
  return brl.format(cents / 100);
}
