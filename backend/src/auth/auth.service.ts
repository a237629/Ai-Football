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
import { ChangePasswordDto, PasswordLoginDto, RegisterDto, SendCodeDto, SmsLoginDto, UpdateProfileDto } from "./dto/auth.dto";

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
        username: await this.nextUsername(),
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
          username: await this.nextUsername(),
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

  async summary(userId: number) {
    await this.ensureProfile(userId);
    const [user, favoriteCount, followCount, aiViews, pickViews, reviewViews] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.favoriteMatch.count({ where: { userId } }),
      this.prisma.matchFollow.count({ where: { userId } }),
      this.prisma.userAIHistory.count({ where: { userId, action: "VIEW_ANALYSIS" } }),
      this.prisma.userAIHistory.count({ where: { userId, action: "VIEW_PICK" } }),
      this.prisma.userAIHistory.count({ where: { userId, action: "VIEW_REVIEW" } }),
    ]);
    if (!user) throw new UnauthorizedException("用户不存在或登录已失效");
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return {
      user: safeUser,
      stats: { favoriteCount, followCount, recentViewedCount: aiViews + pickViews + reviewViews, aiViews, pickViews, reviewViews },
      membership: {
        status: user.membershipTier,
        label: user.membershipTier === "PRO_PLUS" ? "Pro+" : user.membershipTier === "PRO" ? "Pro" : "Free",
        expiresAt: user.membershipExpiresAt,
      },
      recentMatches: [],
    };
  }

  async updateProfile(userId: number, dto: UpdateProfileDto) {
    await this.ensureProfile(userId);
    const username=dto.username?.trim();
    if(username&&(username.length<2||username.length>20))throw new BadRequestException("用户名需要 2-20 个字符");
    if(username){const duplicate=await this.prisma.user.findFirst({where:{username,id:{not:userId}}});if(duplicate)throw new ConflictException("用户名已被使用");}
    const user = await this.prisma.user.update({ where: { id: userId }, data: { ...(username?{username}:{}), ...(dto.avatar!==undefined?{avatar:dto.avatar||null}:{}), ...(dto.gender?{gender:dto.gender}:{}) } });
    const { passwordHash: _passwordHash, ...safeUser } = user; return safeUser;
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(dto.currentPassword, user.passwordHash))) throw new UnauthorizedException("当前密码不正确");
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(dto.newPassword, 12) } });
    return { success: true, message: "密码修改成功" };
  }

  async deactivate(userId: number) { await this.prisma.user.update({ where: { id: userId }, data: { status: "DEACTIVATED" } }); return { success: true, message: "账号已注销" }; }

  async checkUsername(username: string, userId?: number) { const value=username.trim();if(value.length<2||value.length>20)return{available:false,message:"用户名需要 2-20 个字符"};const row=await this.prisma.user.findFirst({where:{username:value,...(userId?{id:{not:userId}}:{})},select:{id:true}});return{available:!row,message:row?"用户名已被使用":"用户名可以使用"}; }

  private async nextUsername(){for(let attempt=0;attempt<10;attempt+=1){const suffix=Math.floor(10000+Math.random()*90000);const username=`AI用户_${suffix}`;if(!await this.prisma.user.findUnique({where:{username}}))return username;}return `AI用户_${Date.now().toString().slice(-8)}`;}
  private async ensureProfile(userId:number){const row=await this.prisma.user.findUnique({where:{id:userId},select:{username:true}});if(row&&!row.username)await this.prisma.user.update({where:{id:userId},data:{username:await this.nextUsername()}});}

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
