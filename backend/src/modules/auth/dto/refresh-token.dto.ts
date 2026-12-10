import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  // Optional so logout without a token stays a no-op; the service enforces presence for refresh.
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;
}
