import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UploadDocumentDto {
  @IsOptional()
  @IsIn(['local', 'cloudinary', 's3'])
  provider?: 'local' | 'cloudinary' | 's3';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  caseId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  /** Upload as a new version of this existing document id */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  replacesDocumentId?: string;

  /** Multipart field: "true" / "false". Ignored for client uploads (always shared). */
  @IsOptional()
  @IsIn(['true', 'false'])
  sharedWithClient?: 'true' | 'false';
}
