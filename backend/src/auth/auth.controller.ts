import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { PasswordLoginDto, RegisterDto, SendCodeDto, SmsLoginDto } from "./dto/auth.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("send-code")
  @HttpCode(HttpStatus.OK)
  sendCode(@Body() dto: SendCodeDto) {
    return this.authService.sendCode(dto);
  }

  @Post("register")
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("login/sms")
  @HttpCode(HttpStatus.OK)
  loginWithSms(@Body() dto: SmsLoginDto) {
    return this.authService.loginWithSms(dto);
  }

  @Post("login/password")
  @HttpCode(HttpStatus.OK)
  loginWithPassword(@Body() dto: PasswordLoginDto) {
    return this.authService.loginWithPassword(dto);
  }
}
