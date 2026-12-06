import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { UploadAttachmentDto } from './attachments.dto';
import { AttachmentsService, MAX_ATTACHMENT_BYTES, UploadedFile as UploadedFileType } from './attachments.service';

@ApiTags('medical-records')
@ApiBearerAuth()
@Controller('patients/:patientId/attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @RequirePermissions(Permission.MEDICAL_RECORDS_WRITE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1, fields: 5 } }))
  @Post()
  upload(
    @CurrentTenantUser() user: TenantUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @UploadedFile() file: UploadedFileType | undefined,
    @Body() dto: UploadAttachmentDto,
    @Req() req: Request,
  ) {
    return this.attachments.upload(user, patientId, file, dto, req.ip);
  }

  @RequirePermissions(Permission.MEDICAL_RECORDS_READ)
  @Get()
  list(@CurrentTenantUser() user: TenantUser, @Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    return this.attachments.list(user, patientId, req.ip);
  }

  // Sem PATCH nem DELETE: anexo de prontuário é imutável.
  @RequirePermissions(Permission.MEDICAL_RECORDS_READ)
  @Get(':id/download')
  async download(
    @CurrentTenantUser() user: TenantUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.attachments.download(user, patientId, id, req.ip);
    res.set({
      'Content-Type': file.mimeType,
      // download forçado (nunca "inline") + nome seguro em ASCII e UTF-8
      'Content-Disposition': `attachment; filename="${file.fileName.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Length': String(file.data.length),
    });
    return new StreamableFile(file.data);
  }
}
