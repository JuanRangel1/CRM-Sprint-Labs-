import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import {
  AppointmentRangeDto,
  CreateAppointmentDto,
  CreateProfessionalDto,
  UpdateAppointmentDto,
  UpdateProfessionalDto,
} from './scheduling.dto';
import { SchedulingService } from './scheduling.service';

@ApiTags('professionals')
@ApiBearerAuth()
@Controller('professionals')
export class ProfessionalsController {
  constructor(private readonly scheduling: SchedulingService) {}

  @RequirePermissions(Permission.PROFESSIONALS_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser) {
    return this.scheduling.listProfessionals(user);
  }

  @RequirePermissions(Permission.PROFESSIONALS_MANAGE)
  @Post()
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateProfessionalDto) {
    return this.scheduling.createProfessional(user, dto);
  }

  @RequirePermissions(Permission.PROFESSIONALS_MANAGE)
  @Patch(':id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProfessionalDto) {
    return this.scheduling.updateProfessional(user, id, dto);
  }
}

@ApiTags('appointments')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly scheduling: SchedulingService) {}

  @RequirePermissions(Permission.APPOINTMENTS_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser, @Query() q: AppointmentRangeDto) {
    return this.scheduling.listAppointments(user, q);
  }

  @RequirePermissions(Permission.APPOINTMENTS_CREATE)
  @Post()
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateAppointmentDto) {
    return this.scheduling.createAppointment(user, dto);
  }

  @RequirePermissions(Permission.APPOINTMENTS_UPDATE)
  @Patch(':id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAppointmentDto) {
    return this.scheduling.updateAppointment(user, id, dto);
  }

  @RequirePermissions(Permission.APPOINTMENTS_DELETE)
  @HttpCode(204)
  @Delete(':id')
  async cancel(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.scheduling.cancelAppointment(user, id);
  }
}
