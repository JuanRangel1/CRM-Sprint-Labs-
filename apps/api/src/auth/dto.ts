import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ClinicType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;
const PASSWORD_MESSAGE = 'A senha deve ter ao menos 8 caracteres, com letras e números';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RegisterClinicDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) clinicName: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(20) document?: string;
  @ApiPropertyOptional({ enum: ClinicType }) @IsOptional() @IsEnum(ClinicType) type?: ClinicType;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) specialties?: string[];
  @ApiProperty() @Transform(lower) @IsEmail() clinicEmail: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) phone?: string;

  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) ownerName: string;
  @ApiProperty() @Transform(lower) @IsEmail() ownerEmail: string;
  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  password: string;
}

export class LoginDto {
  @ApiProperty() @Transform(lower) @IsEmail() email: string;
  @ApiProperty() @IsString() @MaxLength(72) password: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(200) refreshToken: string;
}

export class ForgotPasswordDto {
  @ApiProperty() @Transform(lower) @IsEmail() email: string;
}

export class ResetPasswordDto {
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(200) token: string;
  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  password: string;
}

export class UpdatePreferencesDto {
  /** Receber o aviso diário de validade do estoque por e-mail. */
  @ApiProperty({ required: false }) @IsOptional() @IsBoolean() stockExpiryEmails?: boolean;
}
