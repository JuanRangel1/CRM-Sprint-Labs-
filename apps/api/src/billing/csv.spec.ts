import { centsToDecimalBR, csvCell, toCsv } from './csv';

describe('csv', () => {
  it('formata centavos com vírgula decimal', () => {
    expect(centsToDecimalBR(0)).toBe('0,00');
    expect(centsToDecimalBR(5)).toBe('0,05');
    expect(centsToDecimalBR(123_456)).toBe('1234,56');
    expect(centsToDecimalBR(-250)).toBe('-2,50');
  });
  it('neutraliza fórmulas (injeção de CSV) em textos', () => {
    for (const evil of ['=1+1', '+cmd|x', '-2+3', '@SUM(A1)', '\t=x', '\r=x']) expect(csvCell(evil).replace(/^"/, '')).toMatch(/^'/);
    expect(csvCell('Maria')).toBe('Maria');
    expect(csvCell('a-b')).toBe('a-b'); // hífen no meio é inofensivo
  });
  it('escapa aspas, ponto e vírgula e quebras de linha', () => {
    expect(csvCell('diz "oi"; tchau')).toBe('"diz ""oi""; tchau"');
    expect(csvCell('linha1\nlinha2')).toBe('"linha1\nlinha2"');
    expect(csvCell(null)).toBe('');
  });
  it('números já formatados (raw) não ganham apóstrofo, mas texto igual vindo do usuário ganha', () => {
    const out = toCsv(['v', 'obs'], [[{ raw: '-2,50' }, '-2,50']]);
    expect(out).toBe('\uFEFFv;obs\r\n-2,50;\'-2,50\r\n');
  });
});
