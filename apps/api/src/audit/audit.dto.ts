import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class AuditQueryDto {
  /** Ex.: medical_record.read, privacy.export. Só letras, números, ponto e sublinhado. */
  @IsOptional() @IsString() @Matches(/^[a-z_.]{1,60}$/) action?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() entityId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 30;
}
