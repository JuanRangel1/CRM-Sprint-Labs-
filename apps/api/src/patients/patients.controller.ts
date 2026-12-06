import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { CreatePatientDto, ListQueryDto, UpdatePatientDto } from './patients.dto';
import { PatientsService } from './patients.service';

@ApiTags('patients')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @RequirePermissions(Permission.PATIENTS_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser, @Query() q: ListQueryDto) {
    return this.patients.list(user, q);
  }

  @RequirePermissions(Permission.PATIENTS_READ)
  @Get(':id')
  get(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.patients.get(user, id);
  }

  @RequirePermissions(Permission.PATIENTS_CREATE)
  @Post()
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreatePatientDto) {
    return this.patients.create(user, dto);
  }

  @RequirePermissions(Permission.PATIENTS_UPDATE)
  @Patch(':id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePatientDto) {
    return this.patients.update(user, id, dto);
  }

  @RequirePermissions(Permission.PATIENTS_DELETE)
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.patients.remove(user, id);
  }
}
