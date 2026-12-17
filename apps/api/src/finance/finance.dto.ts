import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, TransactionStatus, TransactionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Teto de R$ 1.000.000,00 por lançamento. */
export const MAX_AMOUNT_CENTS = 100_000_000;

export class CreateTransactionDto {
  @ApiProperty({ enum: TransactionType }) @IsEnum(TransactionType) type: TransactionType;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) description: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(60) category: string;
  @ApiProperty({ description: 'Valor em centavos' }) @IsInt() @Min(1) @Max(MAX_AMOUNT_CENTS) amountCents: number;
  @ApiProperty({ example: '2026-11-30' }) @IsDateString({ strict: true }) dueDate: string;
  @ApiPropertyOptional({ enum: ['PENDING', 'PAID'] }) @IsOptional() @IsIn(['PENDING', 'PAID']) status?: 'PENDING' | 'PAID';
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsUUID() patientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() appointmentId?: string;
}

export class UpdateTransactionDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) description?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(60) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(MAX_AMOUNT_CENTS) amountCents?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString({ strict: true }) dueDate?: string;
  @ApiPropertyOptional({ enum: ['PAID', 'CANCELED'] }) @IsOptional() @IsIn(['PAID', 'CANCELED']) status?: 'PAID' | 'CANCELED';
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
}

export class TransactionListQueryDto {
  @ApiPropertyOptional({ example: '2026-11' }) @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month?: string;
  @ApiPropertyOptional({ enum: TransactionType }) @IsOptional() @IsEnum(TransactionType) type?: TransactionType;
  @ApiPropertyOptional({ enum: TransactionStatus }) @IsOptional() @IsEnum(TransactionStatus) status?: TransactionStatus;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @ApiPropertyOptional({ default: 25 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 25;
}

export class SummaryQueryDto {
  @ApiProperty({ example: '2026-11' }) @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month: string;
}
