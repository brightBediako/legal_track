import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateCaseDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string | null;

  @IsOptional()
  @IsDateString()
  courtDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clientId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  assigneeId?: string | null;
}
