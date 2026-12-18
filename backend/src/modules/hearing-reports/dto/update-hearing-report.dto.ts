import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateHearingReportDto {
  @IsOptional()
  @IsDateString()
  hearingDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  outcome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  nextSteps?: string | null;

  @IsOptional()
  @IsDateString()
  nextHearingDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  internalNotes?: string | null;
}
