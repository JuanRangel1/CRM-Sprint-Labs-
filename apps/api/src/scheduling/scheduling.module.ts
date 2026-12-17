import { Module } from '@nestjs/common';
import { AppointmentsController, ProfessionalsController } from './scheduling.controller';
import { SchedulingService } from './scheduling.service';

@Module({
  controllers: [ProfessionalsController, AppointmentsController],
  providers: [SchedulingService],
})
export class SchedulingModule {}
