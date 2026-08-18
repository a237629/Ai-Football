import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AuthService } from "./auth.service";
import { ChangePasswordDto, PasswordLoginDto, RegisterDto, SendCodeDto, SmsLoginDto, UpdateProfileDto } from "./dto/auth.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("send-code")
  @HttpCode(HttpStatus.OK)
  sendCode(@Body() dto: SendCodeDto, @Req() req: any) {
    return this.authService.sendCode(dto, req.ip);
  }

  @Post("sms/send") @HttpCode(HttpStatus.OK) sendSms(@Body() dto: SendCodeDto, @Req() req: any) { return this.authService.sendCode(dto, req.ip); }
  @Post("sms/verify") @HttpCode(HttpStatus.OK) verifySms(@Body() dto: SmsLoginDto, @Req() req: any) { return this.authService.loginWithSms(dto, req.ip); }

  @Post("register")
  register(@Body() dto: RegisterDto, @Req() req: any) {
    return this.authService.register(dto, req.ip);
  }

  @Post("login/sms")
  @HttpCode(HttpStatus.OK)
  loginWithSms(@Body() dto: SmsLoginDto, @Req() req: any) {
    return this.authService.loginWithSms(dto, req.ip);
  }

  @Post("login/password")
  @HttpCode(HttpStatus.OK)
  loginWithPassword(@Body() dto: PasswordLoginDto) {
    return this.authService.loginWithPassword(dto);
  }

  @Get("me/summary")
  @UseGuards(AuthGuard("jwt"))
  summary(@Req() req: { user: { userId: number } }) {
    return this.authService.summary(req.user.userId);
  }

  @Patch("me/profile") @UseGuards(AuthGuard("jwt")) updateProfile(@Req() req: { user: { userId: number } }, @Body() dto: UpdateProfileDto) { return this.authService.updateProfile(req.user.userId, dto); }
  @Post("me/change-password") @UseGuards(AuthGuard("jwt")) changePassword(@Req() req: { user: { userId: number } }, @Body() dto: ChangePasswordDto) { return this.authService.changePassword(req.user.userId, dto); }
  @Get("me/devices") @UseGuards(AuthGuard("jwt")) devices() { return { data: [{ id: "current", name: "当前浏览器", status: "当前设备", lastActiveAt: new Date().toISOString() }] }; }
  @Delete("me/account") @UseGuards(AuthGuard("jwt")) deactivate(@Req() req: { user: { userId: number } }) { return this.authService.deactivate(req.user.userId); }
}

@Controller("api/auth/sms")
export class SmsAuthController {
  constructor(private readonly authService: AuthService) {}
  @Post("send") @HttpCode(HttpStatus.OK) send(@Body() dto: SendCodeDto, @Req() req: any) { return this.authService.sendCode(dto, req.ip); }
  @Post("verify") @HttpCode(HttpStatus.OK) verify(@Body() dto: SmsLoginDto, @Req() req: any) { return this.authService.loginWithSms(dto, req.ip); }
}

@Controller("api/users") @UseGuards(AuthGuard("jwt"))
export class UsersController { constructor(private readonly authService:AuthService){} @Get("check-username") checkUsername(@Req() req:{user:{userId:number}},@Query("username")username?:string){if(!username)throw new BadRequestException("用户名不能为空");return this.authService.checkUsername(username,req.user.userId);} }
