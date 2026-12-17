import { Module } from '@nestjs/common';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { createFileStorage, FILE_STORAGE } from './storage';
import { createVirusScanner, VIRUS_SCANNER } from './virus-scanner';

@Module({
  controllers: [AttachmentsController],
  providers: [AttachmentsService, { provide: FILE_STORAGE, useFactory: () => createFileStorage() }, { provide: VIRUS_SCANNER, useFactory: () => createVirusScanner() }],
})
export class AttachmentsModule {}
