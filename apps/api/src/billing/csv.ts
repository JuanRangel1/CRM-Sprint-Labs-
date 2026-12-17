/** Valor em centavos → "1234,50" (vírgula decimal, como o Excel em português espera). */
export function centsToDecimalBR(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Uma célula de CSV. Textos começando com = + - @ (ou tab/CR) viram fórmula no Excel/Planilhas
 * ("injeção de CSV"): prefixa-se um apóstrofo. Aspas, ; e quebras de linha são escapados.
 * `raw` marca números já formatados, que não passam pela proteção (um "-" de número é legítimo).
 */
export function csvCell(value: string | number | null | undefined, raw = false): string {
  let s = value == null ? '' : String(value);
  if (!raw && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export type CsvRow = (string | { raw: string } | null | undefined)[];

/** Separador ";" e BOM UTF-8, para abrir direto no Excel brasileiro com acentos. */
export function toCsv(header: string[], rows: CsvRow[]): string {
  const line = (cells: CsvRow) => cells.map((c) => (c && typeof c === 'object' ? csvCell(c.raw, true) : csvCell(c))).join(';');
  return `\uFEFF${[header, ...rows].map((r) => line(r as CsvRow)).join('\r\n')}\r\n`;
}
