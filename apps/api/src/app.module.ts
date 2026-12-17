import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard, PermissionsGuard } from './common/guards';
import { FinanceModule } from './finance/finance.module';
import { Public } from './common/decorators';
import { env } from './config/env';
import { PatientsModule } from './patients/patients.module';
import { PrivacyModule } from './privacy/privacy.module';
import { AuditModule } from './audit/audit.module';
import { InsurancesModule } from './insurances/insurances.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { ReportsModule } from './reports/reports.module';
import { MessagingWebhookModule } from './messaging-webhook/messaging-webhook.module';
import { ClinicSettingsModule } from './clinic-settings/clinic-settings.module';
import { BillingModule } from './billing/billing.module';
import { PublicAppointmentsModule } from './public-appointments/public-appointments.module';
import { PlansModule } from './plans/plans.module';
import { PlatformModule } from './platform/platform.module';
import { PrismaModule } from './prisma/prisma.module';
import { RecordsModule } from './records/records.module';
import { SchedulingModule } from './scheduling/scheduling.module';
import { StockModule } from './stock/stock.module';
import { UsersModule } from './users/users.module';

@ApiTags('health')
@Controller('health')
class HealthController {
  @Public()
  @Get()
  check() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.isTest ? 'silent' : env.isProduction ? 'info' : 'debug',
        redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'],
        autoLogging: { ignore: (req) => req.url === '/health' },
      },
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ limit: 120, ttl: 60_000 }],
      skipIf: () => env.isTest,
    }),
    JwtModule.register({ global: true }),
    PrismaModule,
    PlansModule,
    PlatformModule,
    AuthModule,
    PatientsModule,
    PrivacyModule,
    AuditModule,
    ReportsModule,
    AttachmentsModule,
    InsurancesModule,
    PublicAppointmentsModule,
    BillingModule,
    ClinicSettingsModule,
    MessagingWebhookModule,
    SchedulingModule,
    StockModule,
    UsersModule,
    RecordsModule,
    FinanceModule,
  ],
  controllers: [HealthController],
  providers: [
    // A ordem importa: throttling → autenticação → autorização/tenant.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
