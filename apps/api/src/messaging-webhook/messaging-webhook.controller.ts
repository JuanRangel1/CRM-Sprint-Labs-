import { Body, Controller, Headers, HttpCode, NotFoundException, Post, Res, UnauthorizedException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { isOptOut, nationalMobile, validTwilioSignature } from './twilio';

/**
 * Webhook de mensagens recebidas (Twilio). Só existe se TWILIO_AUTH_TOKEN e TWILIO_WEBHOOK_URL estiverem definidos;
 * sem assinatura válida responde 401 e não toca em nada. Só trata pedidos de saída ("SAIR", "PARAR", "STOP"…).
 */
@ApiExcludeController()
@Public()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('public/messaging')
export class MessagingWebhookController {
  constructor(private readonly prisma: PrismaService) {}

  @HttpCode(200)
  @Post('inbound')
  async inbound(@Body() body: Record<string, unknown>, @Headers('x-twilio-signature') signature: string | undefined, @Res({ passthrough: true }) res: Response) {
    const token = process.env.TWILIO_AUTH_TOKEN;
    const url = process.env.TWILIO_WEBHOOK_URL;
    if (!token || !url) throw new NotFoundException();

    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(body ?? {})) if (typeof v === 'string') params[k] = v;
    if (!validTwilioSignature(token, url, params, signature)) throw new UnauthorizedException();

    res.type('text/xml');
    const phone = nationalMobile(params.From);
    if (!phone || !isOptOut(params.Body)) return '<Response/>';

    await this.prisma.$queryRaw`SELECT revoke_messaging_consent_by_phone(${phone})`;
    return '<Response><Message>Pronto, você não receberá mais lembretes por mensagem. Se mudar de ideia, fale com a clínica.</Message></Response>';
  }
}
