import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Public, SkipTenant } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService, RequestContext } from './auth.service';
import { ForgotPasswordDto, LoginDto, RefreshDto, RegisterClinicDto, ResetPasswordDto, UpdatePreferencesDto } from './dto';

const ctxOf = (req: Request): RequestContext => ({
  userAgent: req.headers['user-agent'],
  ipAddress: req.ip,
});

/** Limite das rotas sensíveis de autenticação, por IP/minuto. Só os testes de navegador sobem isso (AUTH_RATE_LIMIT). */
const STRICT = { default: { limit: Number(process.env.AUTH_RATE_LIMIT) || 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Throttle(STRICT)
  @Post('register')
  register(@Body() dto: RegisterClinicDto, @Req() req: Request) {
    return this.auth.registerClinic(dto, ctxOf(req));
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto.email, dto.password, ctxOf(req));
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return this.auth.refresh(dto.refreshToken, ctxOf(req));
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Body() dto: RefreshDto) {
    await this.auth.logout(dto.refreshToken);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(202)
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'Se o e-mail existir, enviaremos as instruções de redefinição.' };
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(204)
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.password);
  }

  @ApiBearerAuth()
  @SkipTenant()
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const clinic = user.clinicId
      ? await this.prisma.clinic.findUnique({
          where: { id: user.clinicId },
          select: { id: true, name: true, plan: true, type: true, logoUrl: true, stockAlertsEnabled: true },
        })
      : null;
    const prefs = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { stockExpiryEmails: true } });
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: [...user.permissions].sort(),
      clinic,
      preferences: { stockExpiryEmails: prefs.stockExpiryEmails },
    };
  }

  /** Preferências da PRÓPRIA conta (nunca de outro usuário). */
  @ApiBearerAuth()
  @SkipTenant()
  @Patch('me/preferences')
  async updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: UpdatePreferencesDto) {
    const data = dto.stockExpiryEmails === undefined ? {} : { stockExpiryEmails: dto.stockExpiryEmails };
    const saved = await this.prisma.user.update({ where: { id: user.id }, data, select: { stockExpiryEmails: true } });
    return { stockExpiryEmails: saved.stockExpiryEmails };
  }

  @ApiBearerAuth()
  @SkipTenant()
  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.auth.listSessions(user.id);
  }

  @ApiBearerAuth()
  @SkipTenant()
  @HttpCode(204)
  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.auth.revokeSession(user.id, id);
  }
}
