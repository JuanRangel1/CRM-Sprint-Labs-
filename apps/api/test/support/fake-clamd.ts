import { createServer, Server } from 'node:net';

/** clamd falso que fala o protocolo INSTREAM de verdade: reconstrói o conteúdo e responde conforme o que recebeu. */
export function startFakeClamd(verdict: (payload: Buffer) => string = (p) => (p.includes('EICAR-TEST') ? 'stream: Eicar-Test-Signature FOUND' : 'stream: OK')) {
  const received: Buffer[] = [];
  const server: Server = createServer((socket) => {
    let buf = Buffer.alloc(0);
    let started = false;
    const payload: Buffer[] = [];
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!started) {
        const cmd = 'zINSTREAM\0';
        if (buf.length < cmd.length) return;
        if (buf.subarray(0, cmd.length).toString() !== cmd) return socket.end('stream: ERROR\0');
        buf = buf.subarray(cmd.length);
        started = true;
      }
      for (;;) {
        if (buf.length < 4) return;
        const len = buf.readUInt32BE(0);
        if (len === 0) {
          const all = Buffer.concat(payload);
          received.push(all);
          return socket.end(`${verdict(all)}\0`);
        }
        if (buf.length < 4 + len) return;
        payload.push(buf.subarray(4, 4 + len));
        buf = buf.subarray(4 + len);
      }
    });
  });
  return new Promise<{ port: number; received: Buffer[]; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port;
      resolve({ port, received, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}
