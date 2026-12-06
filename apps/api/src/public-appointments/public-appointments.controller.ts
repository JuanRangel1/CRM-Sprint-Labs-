import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators';
import { PublicAppointmentsService } from './public-appointments.service';

const STRICT = { default: { limit: 20, ttl: 60_000 } };

/**
 * GET só mostra (leitores de e-mail e antivírus abrem links sozinhos);
 * quem muda o estado é o POST, disparado por um clique na página.
 */
@ApiTags('public')
@Public()
@Throttle(STRICT)
@Controller('public/appointments')
export class PublicAppointmentsController {
  constructor(private readonly service: PublicAppointmentsService) {}

  @Get(':token')
  view(@Param('token') token: string) {
    return this.service.view(token);
  }

  @HttpCode(200)
  @Post(':token/confirm')
  confirm(@Param('token') token: string, @Req() req: Request) {
    return this.service.act(token, 'confirm', req.ip);
  }

  @HttpCode(200)
  @Post(':token/cancel')
  cancel(@Param('token') token: string, @Req() req: Request) {
    return this.service.act(token, 'cancel', req.ip);
  }
}
