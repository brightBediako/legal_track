import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  firmName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  supportEmail?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  supportPhone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  remindersEnabled?: boolean;

  /** e.g. [7, 1] = remind 7 days and 1 day before a court date */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(365, { each: true })
  courtDateReminderDays?: number[];

  /** 0 turns appointment reminders off */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(168)
  appointmentReminderHours?: number;

  /** 0 turns stale-case nudges off */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  staleCaseDays?: number;

  @IsOptional()
  @IsIn(['off', 'weekly', 'monthly'])
  clientUpdateFrequency?: 'off' | 'weekly' | 'monthly';
}
