import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Campos de texto que acompanham o arquivo no multipart. */
export class UploadAttachmentDto {
  @IsOptional() @IsUUID() recordEntryId?: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
}
