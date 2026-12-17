import { IsString, Length, Equals } from 'class-validator';

export class AnonymizePatientDto {
  @IsString()
  @Length(5, 500)
  reason!: string;

  /** Ação irreversível: o cliente precisa confirmar explicitamente. */
  @Equals(true, { message: 'confirm deve ser true' })
  confirm!: true;
}
