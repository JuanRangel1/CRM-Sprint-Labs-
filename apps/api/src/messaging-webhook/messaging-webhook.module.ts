import { Module } from '@nestjs/common';
import { MessagingWebhookController } from './messaging-webhook.controller';

@Module({ controllers: [MessagingWebhookController] })
export class MessagingWebhookModule {}
