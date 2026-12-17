import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { CreateInsuranceDto, UpdateInsuranceDto } from './insurances.dto';
import { InsurancesService } from './insurances.service';

@ApiTags('insurances')
@ApiBearerAuth()
@Controller('insurances')
export class InsurancesController {
  constructor(private readonly insurances: InsurancesService) {}

  @RequirePermissions(Permission.INSURANCES_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser, @Query('includeInactive') includeInactive?: string) {
    return this.insurances.list(user, includeInactive === 'true');
  }

  @RequirePermissions(Permission.INSURANCES_MANAGE)
  @Post()
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateInsuranceDto) {
    return this.insurances.create(user, dto);
  }

  // Sem DELETE: desative com { active: false }.
  @RequirePermissions(Permission.INSURANCES_MANAGE)
  @Patch(':id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInsuranceDto) {
    return this.insurances.update(user, id, dto);
  }
}
