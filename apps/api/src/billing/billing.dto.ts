import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ClaimStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_AMOUNT_CENTS = 100_000_000;

export class CreateClaimDto {
  @ApiProperty() @IsUUID() insuranceId: string;
  @ApiProperty() @IsUUID() patientId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() appointmentId?: string;
  @ApiProperty({ example: '2026-11-30' }) @IsDateString({ strict: true }) serviceDate: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) description: string;
  @ApiPropertyOptional({ description: 'Código TUSS (texto livre, não validado)' }) @IsOptional() @Transform(trim) @IsString() @MaxLength(20) procedureCode?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(40) authorizationNumber?: string;
  @ApiProperty({ description: 'Valor cobrado, em centavos' }) @IsInt() @Min(1) @Max(MAX_AMOUNT_CENTS) amountCents: number;
}

/** Só guias em rascunho são editáveis; convênio e paciente não mudam (cancele e crie outra). */
export class UpdateClaimDto {
  @IsOptional() @IsDateString({ strict: true }) serviceDate?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) description?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) procedureCode?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) authorizationNumber?: string;
  @IsOptional() @IsInt() @Min(1) @Max(MAX_AMOUNT_CENTS) amountCents?: number;
}

export class TransitionClaimDto {
  @ApiProperty({ enum: ClaimStatus }) @IsEnum(ClaimStatus) to: ClaimStatus;
  /** PAID: valor efetivamente pago (1 até o cobrado; a diferença é glosa). */
  @IsOptional() @IsInt() @Min(1) @Max(MAX_AMOUNT_CENTS) paidAmountCents?: number;
  /** DENIED: motivo informado pelo convênio. */
  @IsOptional() @Transform(trim) @IsString() @MinLength(3) @MaxLength(300) denialReason?: string;
}

export class ClaimListQueryDto {
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) competence?: string;
  @IsOptional() @IsUUID() insuranceId?: string;
  @IsOptional() @IsEnum(ClaimStatus) status?: ClaimStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 20;
}

export class ClaimSummaryQueryDto {
  @ApiProperty({ example: '2026-11' }) @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) competence: string;
}

export class ClaimExportQueryDto {
  @ApiProperty({ example: '2026-11' }) @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) competence: string;
  @IsOptional() @IsUUID() insuranceId?: string;
}

export class CreateBatchDto {
  @ApiProperty() @IsUUID() insuranceId: string;
  @ApiProperty({ example: '2026-11' }) @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) competence: string;
}

export class UpdateBatchDto {
  @ApiProperty({ description: 'Protocolo de recebimento informado pelo convênio' }) @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) protocol: string;
}

export class BatchListQueryDto {
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) competence?: string;
}
