import { IsBoolean, IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateHearingReportDto {
  @IsDateString()
  hearingDate!: string;

  @IsString()
  @MaxLength(10000)
  outcome!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  nextSteps?: string;

  @IsOptional()
  @IsDateString()
  nextHearingDate?: string;

  /** Staff-only notes; never shown to the client. */
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  internalNotes?: string;

  /** Publish immediately (notifies the client) instead of saving a draft. */
  @IsOptional()
  @IsBoolean()
  publish?: boolean;
}
