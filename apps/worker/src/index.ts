import { loadEnvFiles, parseDatabaseUrl } from '@crmclinicas/types';

loadEnvFiles();

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import { loadEnv } from './env';
import { createMailer } from './mailer';
import { createMessenger } from './messenger';
import { createPrismaStore, createStockExpiryStore } from './prisma-store';
import { startWorker } from './worker';

async function main() {
  const log = pino({ level: process.env.LOG_LEVEL ?? 'info', base: { app: 'worker' } });
  const env = loadEnv();
  const db = parseDatabaseUrl(process.env.DATABASE_URL);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.connectionString }, { schema: db.schema }) });

  const worker = await startWorker({
    redisUrl: env.redisUrl,
    mailer: createMailer(env, log),
    messenger: createMessenger(env, log) ?? undefined,
    messageChannel: env.messageChannel ?? undefined,
    store: createPrismaStore(prisma),
    stockStore: createStockExpiryStore(prisma),
    stockAlertHour: env.stockAlertHour,
    reminderScanMinutes: env.reminderScanMinutes,
    webUrl: env.webUrl ?? undefined,
    log,
  });
  log.info({ smtp: env.smtp ? env.smtp.host : 'desligado (modo desenvolvimento)', mensagens: env.messageChannel ? `${env.messageChannel}${env.twilio ? '' : ' (modo desenvolvimento)'}` : 'desligado' }, 'worker iniciado');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, 'encerrando worker');
    // se algo travar, não deixa o contêiner pendurado
    const timer = setTimeout(() => process.exit(1), 25_000);
    try {
      await worker.close();
      await prisma.$disconnect();
      clearTimeout(timer);
      process.exit(0);
    } catch (err) {
      log.error({ err: (err as Error).message }, 'erro ao encerrar');
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
