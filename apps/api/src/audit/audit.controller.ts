import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { AuditQueryDto } from './audit.dto';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @RequirePermissions(Permission.AUDIT_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser, @Query() q: AuditQueryDto) {
    return this.audit.list(user, q);
  }

  @RequirePermissions(Permission.AUDIT_READ)
  @Get('actions')
  actions(@CurrentTenantUser() user: TenantUser) {
    return this.audit.actions(user);
  }
}
