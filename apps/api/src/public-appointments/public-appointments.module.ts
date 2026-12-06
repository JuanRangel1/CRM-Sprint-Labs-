import { Module } from '@nestjs/common';
import { PublicAppointmentsController } from './public-appointments.controller';
import { PublicAppointmentsService } from './public-appointments.service';

@Module({ controllers: [PublicAppointmentsController], providers: [PublicAppointmentsService] })
export class PublicAppointmentsModule {}
