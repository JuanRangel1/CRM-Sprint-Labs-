import { startFakeClamd } from '../../test/support/fake-clamd';
import { ClamdScanner, createVirusScanner, NoopScanner } from './virus-scanner';

describe('ClamdScanner (protocolo INSTREAM contra um clamd falso)', () => {
  it('envia o conteúdo inteiro, em blocos, e entende OK', async () => {
    const srv = await startFakeClamd();
    try {
      const data = Buffer.alloc(200_000, 7); // > 64 KiB: exige vários blocos
      const r = await new ClamdScanner('127.0.0.1', srv.port).scan(data);
      expect(r).toEqual({ clean: true });
      expect(srv.received[0].equals(data)).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it('entende FOUND e devolve a assinatura', async () => {
    const srv = await startFakeClamd();
    try {
      const r = await new ClamdScanner('127.0.0.1', srv.port).scan(Buffer.from('xx EICAR-TEST yy'));
      expect(r).toEqual({ clean: false, signature: 'Eicar-Test-Signature' });
    } finally {
      await srv.close();
    }
  });

  it('erro, resposta estranha ou servidor fora do ar viram exceção (nunca "limpo")', async () => {
    const srv = await startFakeClamd(() => 'stream: ERROR');
    await expect(new ClamdScanner('127.0.0.1', srv.port).scan(Buffer.from('a'))).rejects.toThrow(/inesperada/);
    await srv.close();
    await expect(new ClamdScanner('127.0.0.1', srv.port, 500).scan(Buffer.from('a'))).rejects.toThrow(/clamd/);
  });

  it('sem CLAMD_HOST nada é verificado; com host inválido a configuração falha', async () => {
    expect(createVirusScanner({})).toBeInstanceOf(NoopScanner);
    expect(createVirusScanner({ CLAMD_HOST: 'x' })).toBeInstanceOf(ClamdScanner);
    expect(() => createVirusScanner({ CLAMD_HOST: 'x', CLAMD_PORT: '99999' })).toThrow(/CLAMD_PORT/);
  });
});
