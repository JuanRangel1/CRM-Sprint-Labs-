import { connect } from 'node:net';

export const VIRUS_SCANNER = Symbol('VIRUS_SCANNER');

export type ScanResult = { clean: true } | { clean: false; signature: string };

export interface VirusScanner {
  /** Lança erro se o antivírus não responder (quem chama decide se falha fechado ou aberto). */
  scan(data: Buffer): Promise<ScanResult>;
}

/** Sem antivírus configurado: tudo passa (comportamento anterior). */
export class NoopScanner implements VirusScanner {
  async scan(): Promise<ScanResult> {
    return { clean: true };
  }
}

const CHUNK = 64 * 1024;

/**
 * Cliente do protocolo `INSTREAM` do clamd (ClamAV) sobre TCP:
 * "zINSTREAM\0", depois blocos [tamanho uint32 big-endian][bytes], terminando com tamanho 0.
 * Resposta: "stream: OK", "stream: <assinatura> FOUND" ou "... ERROR".
 */
export class ClamdScanner implements VirusScanner {
  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly timeoutMs = 20_000,
  ) {}

  scan(data: Buffer): Promise<ScanResult> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host: this.host, port: this.port });
      const chunks: Buffer[] = [];
      let done = false;
      const finish = (fn: () => void) => {
        if (done) return;
        done = true;
        socket.destroy();
        fn();
      };
      socket.setTimeout(this.timeoutMs, () => finish(() => reject(new Error('clamd: tempo esgotado'))));
      socket.on('error', (e) => finish(() => reject(new Error(`clamd: ${e.message}`))));
      socket.on('data', (c) => chunks.push(c));
      socket.on('end', () =>
        finish(() => {
          const reply = Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim();
          if (/^stream: OK$/i.test(reply)) return resolve({ clean: true });
          const found = /^stream: (.+) FOUND$/i.exec(reply);
          if (found) return resolve({ clean: false, signature: found[1] });
          reject(new Error(`clamd: resposta inesperada (${reply.slice(0, 80) || 'vazia'})`));
        }),
      );
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        for (let i = 0; i < data.length; i += CHUNK) {
          const part = data.subarray(i, i + CHUNK);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          socket.write(len);
          socket.write(part);
        }
        socket.write(Buffer.alloc(4)); // fim do fluxo
      });
    });
  }
}

export function createVirusScanner(e: NodeJS.ProcessEnv = process.env): VirusScanner {
  if (!e.CLAMD_HOST) return new NoopScanner();
  const port = Number(e.CLAMD_PORT ?? 3310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('CLAMD_PORT inválida');
  return new ClamdScanner(e.CLAMD_HOST, port);
}
