import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';

export class UpdateClinicSettingsDto {
  @IsOptional()
  @IsBoolean()
  stockAlertsEnabled?: boolean;
}

/** Configurações da PRÓPRIA clínica (o id vem do token, nunca do corpo). */
@ApiTags('clinic')
@ApiBearerAuth()
@Controller('clinic/settings')
export class ClinicSettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermissions(Permission.CLINIC_READ)
  @Get()
  get(@CurrentTenantUser() user: TenantUser) {
    return this.prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { stockAlertsEnabled: true } });
  }

  @RequirePermissions(Permission.CLINIC_MANAGE)
  @Patch()
  async update(@CurrentTenantUser() user: TenantUser, @Body() dto: UpdateClinicSettingsDto) {
    const current = await this.prisma.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { stockAlertsEnabled: true } });
    if (dto.stockAlertsEnabled === undefined || dto.stockAlertsEnabled === current.stockAlertsEnabled) return current;
    const updated = await this.prisma.clinic.update({ where: { id: user.clinicId }, data: { stockAlertsEnabled: dto.stockAlertsEnabled }, select: { stockAlertsEnabled: true } });
    await this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.id, action: 'clinic.settings_changed', entity: 'Clinic', entityId: user.clinicId, metadata: { stockAlertsEnabled: dto.stockAlertsEnabled } },
    });
    return updated;
  }
}
