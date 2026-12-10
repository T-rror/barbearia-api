import {
  IsOptional,
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
  MaxLength,
} from 'class-validator';

export class signUpDTO {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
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
  @IsNotEmpty()
  @MinLength(8)
  password: string;
}

export class signinDTO {
  @IsEmail()
  email: string;
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class GoogleSignInDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  credential: string;

  @IsString()
  @Matches(/^\(?\d{2}\)?\s?\d{4,5}-?\d{4}$/)
  @IsOptional()
  phone?: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() @MaxLength(72) currentPassword: string;
  @IsString() @MinLength(8) @MaxLength(72) newPassword: string;
}
export class RequestPasswordResetDto {
  @IsEmail() @MaxLength(254) email: string;
}
export class ResetPasswordDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) token: string;
  @IsString() @MinLength(8) @MaxLength(72) newPassword: string;
}
