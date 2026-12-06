import 'reflect-metadata';
import { loadEnvFiles } from '@crmclinicas/types';

// precisa vir antes de importar qualquer módulo que leia process.env
loadEnvFiles();

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, useStructuredLogger } from './configure-app';
import { env } from './config/env';
import { PrismaService } from './prisma/prisma.service';
import { assertRlsEnforced } from './prisma/rls-guard';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  useStructuredLogger(app);
  configureApp(app, { swagger: !env.isProduction });
  app.enableShutdownHooks();
  if (env.isProduction) {
    void env.jwtAccessSecret; // falha já na subida, não no primeiro login
    await assertRlsEnforced(app.get(PrismaService));
  }
  await app.listen(env.port);
}

bootstrap();
