import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, RequirePermissions, SkipTenant } from '../common/decorators';
import { PLATFORM_MANAGE } from '../common/permissions';
import { PlatformClinicsQueryDto, UpdatePlatformClinicDto } from './platform.dto';
import { PlatformService } from './platform.service';

/** Só SUPER_ADMIN (permissão `platform:manage`, que nenhum papel de clínica recebe). */
@ApiTags('platform')
@ApiBearerAuth()
@SkipTenant()
@RequirePermissions(PLATFORM_MANAGE)
@Controller('platform/clinics')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get()
  list(@Query() q: PlatformClinicsQueryDto) {
    return this.platform.list(q);
  }

  @Patch(':id')
  update(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlatformClinicDto, @Ip() ip: string) {
    return this.platform.update(actor, id, dto, ip);
  }
}
