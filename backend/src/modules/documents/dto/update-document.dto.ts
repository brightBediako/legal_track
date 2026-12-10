import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  /** Show this document (all versions) in the client portal. */
  @IsOptional()
  @IsBoolean()
  sharedWithClient?: boolean;
}
