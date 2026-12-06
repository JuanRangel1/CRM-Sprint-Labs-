import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { CreateRecordEntryDto, RecordListQueryDto } from './records.dto';
import { RecordsService } from './records.service';

@ApiTags('medical-records')
@ApiBearerAuth()
@Controller('patients/:patientId/records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @RequirePermissions(Permission.MEDICAL_RECORDS_READ)
  @Get()
  list(
    @CurrentTenantUser() user: TenantUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() q: RecordListQueryDto,
    @Req() req: Request,
  ) {
    return this.records.list(user, patientId, q, req.ip);
  }

  // Não existem PATCH nem DELETE: o prontuário é imutável. Correção = adendo.
  @RequirePermissions(Permission.MEDICAL_RECORDS_WRITE)
  @Post()
  create(
    @CurrentTenantUser() user: TenantUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: CreateRecordEntryDto,
    @Req() req: Request,
  ) {
    return this.records.create(user, patientId, dto, req.ip);
  }
}
