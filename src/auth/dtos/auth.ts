import { IsEmail, IsNotEmpty, IsString, Matches, MinLength, MaxLength } from 'class-validator';

export class signUpDTO {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;
  @IsEmail()
  email: string;
  @IsNotEmpty()
  @IsString()
  @Matches(/^\(?\d{2}\)?\s?\d{4,5}-?\d{4}$/, {
    message: 'Telefone deve estar no formato (XX)XXXXX-XXXX',
  })
  phone: string;  
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

export class signinDTO {
  @IsEmail()
  email: string;
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password: string;
}
