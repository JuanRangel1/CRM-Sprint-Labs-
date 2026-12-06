import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRecordEntryDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(150) title?: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20000) content: string;
  /** Registro que este adendo corrige/complementa. */
  @ApiPropertyOptional() @IsOptional() @IsUUID() amendsId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() appointmentId?: string;
}

export class RecordListQueryDto {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) pageSize?: number = 20;
}
