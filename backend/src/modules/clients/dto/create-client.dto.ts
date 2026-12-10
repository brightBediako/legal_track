import { IsString, MaxLength } from 'class-validator';

export class CreateClientDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsString()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MaxLength(50)
  phone!: string;

  @IsString()
  @MaxLength(200)
  location!: string;
}
