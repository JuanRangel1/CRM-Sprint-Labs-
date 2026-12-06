import { ClinicStatus, PlanTier } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class PlatformClinicsQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsEnum(PlanTier) plan?: PlanTier;
  @IsOptional() @IsEnum(ClinicStatus) status?: ClinicStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 25;
}

export class UpdatePlatformClinicDto {
  @IsOptional() @IsEnum(PlanTier) plan?: PlanTier;
  @IsOptional() @IsEnum(ClinicStatus) status?: ClinicStatus;
  /** `null` remove a data de fim do teste. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsDateString() trialEndsAt?: string | null;
}
