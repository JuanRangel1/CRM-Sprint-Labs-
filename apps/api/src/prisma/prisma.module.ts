import { Global, Module } from '@nestjs/common';
import { buildPrisma, PrismaLifecycle, PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [{ provide: PrismaService, useFactory: () => buildPrisma() }, PrismaLifecycle],
  exports: [PrismaService],
})
export class PrismaModule {}
