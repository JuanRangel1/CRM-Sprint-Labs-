import { IsDateString } from 'class-validator';

export class OverviewQueryDto {
  @IsDateString() from!: string;
  @IsDateString() to!: string;
}
