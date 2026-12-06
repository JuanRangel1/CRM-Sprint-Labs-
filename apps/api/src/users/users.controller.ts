import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { InviteUserDto, UpdateUserDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @RequirePermissions(Permission.USERS_READ)
  @Get()
  list(@CurrentTenantUser() actor: TenantUser) {
    return this.users.list(actor);
  }

  @RequirePermissions(Permission.USERS_MANAGE)
  @Post('invite')
  invite(@CurrentTenantUser() actor: TenantUser, @Body() dto: InviteUserDto) {
    return this.users.invite(actor, dto);
  }

  @RequirePermissions(Permission.USERS_MANAGE)
  @HttpCode(202)
  @Post(':id/resend-invite')
  async resendInvite(@CurrentTenantUser() actor: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.users.resendInvite(actor, id);
    return { message: 'Convite reenviado.' };
  }

  // Exige users:manage. O service ainda aplica a hierarquia de papéis e
  // restringe a autoedição ao nome.
  @RequirePermissions(Permission.USERS_MANAGE)
  @Patch(':id')
  update(@CurrentTenantUser() actor: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(actor, id, dto);
  }
}
