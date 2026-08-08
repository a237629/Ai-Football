import { IsIn, IsOptional, IsString, Matches, MinLength } from "class-validator";

const PHONE_PATTERN = /^1[3-9]\d{9}$/;
const CODE_PATTERN = /^\d{6}$/;

export class SendCodeDto {
  @Matches(PHONE_PATTERN, { message: "Please enter a valid mainland China phone number" })
  phone!: string;

  @IsOptional()
  @IsIn(["LOGIN", "REGISTER"])
  purpose?: "LOGIN" | "REGISTER";
}

export class RegisterDto {
  @Matches(PHONE_PATTERN, { message: "Please enter a valid mainland China phone number" })
  phone!: string;

  @Matches(CODE_PATTERN, { message: "Verification code must contain 6 digits" })
  code!: string;

  @IsString()
  @MinLength(8, { message: "Password must contain at least 8 characters" })
  password!: string;

  @IsOptional()
  @IsString()
  nickname?: string;
}

export class SmsLoginDto {
  @Matches(PHONE_PATTERN, { message: "Please enter a valid mainland China phone number" })
  phone!: string;

  @Matches(CODE_PATTERN, { message: "Verification code must contain 6 digits" })
  code!: string;
}

export class PasswordLoginDto {
  @Matches(PHONE_PATTERN, { message: "Please enter a valid mainland China phone number" })
  phone!: string;

  @IsString()
  @MinLength(8, { message: "Password must contain at least 8 characters" })
  password!: string;
}
