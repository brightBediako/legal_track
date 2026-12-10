import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateTimelineEventDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  body?: string;
}
