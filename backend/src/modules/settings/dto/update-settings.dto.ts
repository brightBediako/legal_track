import { IsOptional, IsString, MaxLength } from 'class-validator';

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
}
