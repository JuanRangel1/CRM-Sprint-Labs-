import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { env } from './config/env';
import { tenantContextMiddleware } from './prisma/tenant-context';

/** Configuração compartilhada entre main.ts e os testes e2e. */
export function configureApp(app: INestApplication, opts: { swagger?: boolean } = {}) {
  app.use(helmet());
  app.use(tenantContextMiddleware);
  app.enableCors({ origin: env.corsOrigin, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true, // rejeita campos desconhecidos (ex.: clinicId)
      transform: true,
    }),
  );

  if (opts.swagger) {
    const config = new DocumentBuilder()
      .setTitle('CRMCLINICAS API')
      .setDescription('Plataforma SaaS multi-tenant para gestão de clínicas')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  }
  return app;
}

export function useStructuredLogger(app: INestApplication) {
  app.useLogger(app.get(Logger));
}
