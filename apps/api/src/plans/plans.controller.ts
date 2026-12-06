import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { PlansService } from './plans.service';

@ApiTags('plan')
@ApiBearerAuth()
@Controller('plan')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  /** Plano atual, fim do teste e uso versus limites. */
  @RequirePermissions(Permission.CLINIC_READ)
  @Get()
  overview(@CurrentTenantUser() user: TenantUser) {
    return this.plans.overview(user.clinicId);
  }
}
