import { detectFileType, safeFileName } from './file-type';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('detectFileType (pelos bytes)', () => {
  it('reconhece PDF, PNG, JPEG e WebP', () => {
    expect(detectFileType(Buffer.from('%PDF-1.7\n...'))?.mime).toBe('application/pdf');
    expect(detectFileType(PNG)?.mime).toBe('image/png');
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.mime).toBe('image/jpeg');
    expect(detectFileType(Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')]))?.mime).toBe('image/webp');
  });

  it('recusa HTML, SVG, scripts, executáveis, texto e vazio, mesmo com cara de documento', () => {
    for (const bad of ['<html><script>alert(1)</script>', '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', '#!/bin/sh\nrm -rf /', 'MZ\x90\x00 executável', 'texto qualquer', '']) {
      expect(detectFileType(Buffer.from(bad))).toBeNull();
    }
    expect(detectFileType(Buffer.from('  %PDF-1.7'))).toBeNull(); // assinatura precisa estar no início
  });
});

describe('safeFileName', () => {
  it('usa a extensão detectada, não a declarada', () => {
    expect(safeFileName('laudo.exe', 'pdf')).toBe('laudo.pdf');
    expect(safeFileName('exame.final.PDF', 'pdf')).toBe('exame.final.pdf');
  });

  it('remove caminhos, aspas, quebras de linha e caracteres de controle', () => {
    expect(safeFileName('../../etc/passwd', 'pdf')).toBe('passwd.pdf');
    expect(safeFileName('C:\\Users\\x\\raio-x.png', 'png')).toBe('raio-x.png');
    const evil = safeFileName('a"\r\nSet-Cookie: x=1.pdf', 'pdf');
    expect(evil).not.toMatch(/["\r\n]/);
    expect(safeFileName('\u0000\u0007.pdf', 'pdf')).toBe('documento.pdf');
  });

  it('nome vazio ou só pontos vira "documento"; nomes longos são cortados; acentos são mantidos', () => {
    expect(safeFileName(undefined, 'jpg')).toBe('documento.jpg');
    expect(safeFileName('....pdf', 'pdf')).toBe('documento.pdf');
    expect(safeFileName('a'.repeat(500) + '.pdf', 'pdf').length).toBeLessThanOrEqual(104);
    expect(safeFileName('Ressonância José.pdf', 'pdf')).toBe('Ressonância José.pdf');
  });
});
