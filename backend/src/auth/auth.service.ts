import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { User } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { PasswordLoginDto, RegisterDto, SendCodeDto, SmsLoginDto } from "./dto/auth.dto";

type VerificationCode = { code: string; expiresAt: number };

@Injectable()
export class AuthService {
  private readonly verificationCodes = new Map<string, VerificationCode>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  sendCode(dto: SendCodeDto) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    this.verificationCodes.set(dto.phone, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return { message: "Mock verification code generated", expiresIn: 300, code };
  }

  async register(dto: RegisterDto) {
    this.verifyCode(dto.phone, dto.code);
    const existingUser = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (existingUser) throw new ConflictException("Phone number is already registered");

    const user = await this.prisma.user.create({
      data: {
        phone: dto.phone,
        passwordHash: await bcrypt.hash(dto.password, 12),
        nickname: dto.nickname,
        phoneVerified: true,
      },
    });
    this.verificationCodes.delete(dto.phone);
    return this.createAuthResponse(user);
  }

  async loginWithSms(dto: SmsLoginDto) {
    this.verifyCode(dto.phone, dto.code);

    let user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });

    if (!user) {
      // The schema keeps password non-null for password login. SMS-created users
      // receive an unknown random password hash until a password-setting flow exists.
      user = await this.prisma.user.create({
        data: {
          phone: dto.phone,
          passwordHash: await bcrypt.hash(randomUUID(), 12),
          status: "ACTIVE",
          phoneVerified: true,
        },
      });
    } else if (user.status !== "ACTIVE") {
      throw new UnauthorizedException("Account is unavailable");
    } else if (!user.phoneVerified) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { phoneVerified: true },
      });
    }
    this.verificationCodes.delete(dto.phone);
    return this.createAuthResponse(user);
  }

  async loginWithPassword(dto: PasswordLoginDto) {
    const user = await this.getActiveUser(dto.phone);
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException("手机号或密码错误");
    }
    return this.createAuthResponse(user);
  }

  private verifyCode(phone: string, code: string) {
    const saved = this.verificationCodes.get(phone);
    if (!saved || saved.expiresAt < Date.now()) {
      this.verificationCodes.delete(phone);
      throw new BadRequestException("验证码不存在或已过期");
    }
    if (saved.code !== code) throw new BadRequestException("验证码错误，请重新输入");
  }

  private async getActiveUser(phone: string) {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || user.status !== "ACTIVE") {
      throw new UnauthorizedException("手机号或密码错误");
    }
    return user;
  }

  private async createAuthResponse(user: User) {
    const token = await this.jwtService.signAsync({
      userId: user.id,
      sub: user.id,
      phone: user.phone,
      role: user.role,
    });
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return { token, user: safeUser };
  }
}
