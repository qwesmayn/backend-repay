import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Без MinLength у пароля: правила длины — для новых паролей (RegisterDto).
 * Если минимум когда-нибудь поднимут, пользователи со старыми паролями должны по-прежнему входить.
 */
export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
