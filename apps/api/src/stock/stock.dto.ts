import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StockMovementType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_QTY = 1_000_000;

export class CreateStockItemDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) name: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(40) sku?: string;
  @ApiPropertyOptional({ example: 'un' }) @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(12) unit?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(MAX_QTY) minQuantity?: number;
}

export class UpdateStockItemDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) sku?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(12) unit?: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_QTY) minQuantity?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class StockListQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean() lowOnly?: boolean;
  @IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean() includeInactive?: boolean;
}

export class CreateMovementDto {
  @ApiProperty({ enum: StockMovementType }) @IsEnum(StockMovementType) type: StockMovementType;
  /** IN/OUT: quantidade movimentada (> 0). ADJUST: o NOVO saldo contado (>= 0). */
  @ApiProperty() @IsInt() @Min(0) @Max(MAX_QTY) quantity: number;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(200) reason?: string;

  /** IN: lote que está entrando (cria o lote se não existir). */
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(40) lotCode?: string;
  /** IN com lote: validade (yyyy-mm-dd). Opcional; não pode estar no passado. */
  @ApiPropertyOptional({ example: '2027-06-30' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiresAt?: string;
  /** OUT/ADJUST: lote específico (descarte de vencido, contagem por lote). Sem ele, a saída é FEFO. */
  @ApiPropertyOptional() @IsOptional() @IsUUID() batchId?: string;
  /** OUT: paciente que recebeu o material (rastreabilidade de lote). Exige também a permissão patients:read. */
  @ApiPropertyOptional() @IsOptional() @IsUUID() patientId?: string;
  /** OUT: consulta em que o material foi usado. Define o paciente (se também informado, tem de ser o mesmo). */
  @ApiPropertyOptional() @IsOptional() @IsUUID() appointmentId?: string;
}

export class ExpiringQueryDto {
  /** Janela em dias; 0 = só o que já venceu. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) days?: number = 30;
}

export class MovementsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 30;
}
