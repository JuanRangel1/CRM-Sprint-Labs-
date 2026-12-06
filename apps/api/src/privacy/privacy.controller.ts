import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { AnonymizePatientDto } from './privacy.dto';
import { PrivacyService } from './privacy.service';

@ApiTags('privacy')
@ApiBearerAuth()
@Controller('patients/:id')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @RequirePermissions(Permission.PRIVACY_MANAGE)
  @Get('export')
  export(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const perms = (req as Request & { user: AuthUser }).user.permissions;
    return this.privacy.export(user, id, perms.has(Permission.MEDICAL_RECORDS_READ), req.ip);
  }

  @RequirePermissions(Permission.PRIVACY_MANAGE)
  @HttpCode(204)
  @Post('anonymize')
  async anonymize(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnonymizePatientDto, @Req() req: Request) {
    await this.privacy.anonymize(user, id, dto.reason, req.ip);
  }
}
