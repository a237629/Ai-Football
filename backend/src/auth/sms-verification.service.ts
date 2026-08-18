import { BadRequestException, HttpException, HttpStatus, Injectable, ServiceUnavailableException } from "@nestjs/common";
import DypnsapiClient, { CheckSmsVerifyCodeRequest, SendSmsVerifyCodeRequest } from "@alicloud/dypnsapi20170525";
import { Config } from "@alicloud/openapi-client";
import { createHash, randomInt } from "crypto";
import { PrismaService } from "../prisma/prisma.service";

export interface SmsVerificationProvider { readonly name: string; send(phone: string): Promise<{ ok: boolean; reason?: string }>; verify(phone: string, code: string): Promise<{ ok: boolean; reason?: string }>; }

export class AliyunPnvsSmsProvider implements SmsVerificationProvider {
  readonly name = "ALIYUN_PNVS";
  private readonly client: DypnsapiClient;
  constructor() { this.client = new DypnsapiClient(new Config({ accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID, accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET, endpoint: "dypnsapi.aliyuncs.com" })); }
  async send(phone: string) {
    const body = (await this.client.sendSmsVerifyCode(new SendSmsVerifyCodeRequest({ phoneNumber: phone, countryCode: process.env.ALIYUN_SMS_COUNTRY_CODE || "86", signName: process.env.ALIYUN_SMS_SIGN_NAME, templateCode: process.env.ALIYUN_SMS_TEMPLATE_CODE, templateParam: JSON.stringify({ code: "##code##", min: "5" }), codeType: 1, codeLength: 6, validTime: 300, interval: 60, duplicatePolicy: 1, returnVerifyCode: false, ...(process.env.ALIYUN_SMS_SCHEME_NAME ? { schemeName: process.env.ALIYUN_SMS_SCHEME_NAME } : {}) }))).body;
    return { ok: body?.code === "OK", reason: body?.code || "PROVIDER_ERROR" };
  }
  async verify(phone: string, code: string) {
    const body = (await this.client.checkSmsVerifyCode(new CheckSmsVerifyCodeRequest({ phoneNumber: phone, verifyCode: code, countryCode: process.env.ALIYUN_SMS_COUNTRY_CODE || "86", caseAuthPolicy: 1, ...(process.env.ALIYUN_SMS_SCHEME_NAME ? { schemeName: process.env.ALIYUN_SMS_SCHEME_NAME } : {}) }))).body;
    const ok = body?.code === "OK" && body?.model?.verifyResult === "PASS";
    return { ok, reason: ok ? "PASS" : body?.code || body?.model?.verifyResult || "VERIFY_FAILED" };
  }
}

export class MockSmsProvider implements SmsVerificationProvider {
  readonly name = "MOCK";
  private readonly codes = new Map<string, { code: string; expiresAt: number }>();
  async send(phone: string) { this.codes.set(phone, { code: randomInt(100000, 1000000).toString(), expiresAt: Date.now() + 300_000 }); return { ok: true }; }
  async verify(phone: string, code: string) { const saved = this.codes.get(phone); const ok = !!saved && saved.expiresAt >= Date.now() && saved.code === code; if (ok) this.codes.delete(phone); return { ok, reason: ok ? "PASS" : "INVALID_OR_EXPIRED" }; }
}

@Injectable()
export class SmsVerificationService {
  private readonly provider: SmsVerificationProvider;
  constructor(private readonly prisma: PrismaService) {
    const configured = (process.env.SMS_PROVIDER || "MOCK").toUpperCase();
    if (configured === "MOCK" && process.env.NODE_ENV === "production") throw new Error("SMS_PROVIDER=MOCK is forbidden in production");
    if (configured === "ALIYUN_PNVS") { for (const key of ["ALIYUN_ACCESS_KEY_ID", "ALIYUN_ACCESS_KEY_SECRET", "ALIYUN_SMS_SIGN_NAME", "ALIYUN_SMS_TEMPLATE_CODE"]) if (!process.env[key]) throw new Error(`${key} is required for ALIYUN_PNVS`); this.provider = new AliyunPnvsSmsProvider(); }
    else if (configured === "MOCK") this.provider = new MockSmsProvider(); else throw new Error(`Unsupported SMS_PROVIDER: ${configured}`);
  }
  async send(phone: string, ip: string) {
    const { phoneHash, ipHash } = this.identities(phone, ip), now = Date.now();
    const [last, hourPhone, dayPhone, hourIp] = await Promise.all([
      this.prisma.smsAuthenticationEvent.findFirst({ where: { phoneHash, event: "SEND_SUCCESS" }, orderBy: { createdAt: "desc" } }),
      this.prisma.smsAuthenticationEvent.count({ where: { phoneHash, event: "SEND_SUCCESS", createdAt: { gte: new Date(now - 3_600_000) } } }),
      this.prisma.smsAuthenticationEvent.count({ where: { phoneHash, event: "SEND_SUCCESS", createdAt: { gte: new Date(now - 86_400_000) } } }),
      this.prisma.smsAuthenticationEvent.count({ where: { ipHash, event: "SEND_SUCCESS", createdAt: { gte: new Date(now - 3_600_000) } } }),
    ]);
    if (last && now - last.createdAt.getTime() < 60_000) throw new HttpException({ code: "SMS_COOLDOWN", retryAfter: Math.ceil((60_000 - (now - last.createdAt.getTime())) / 1000) }, HttpStatus.TOO_MANY_REQUESTS);
    if (hourPhone >= 5 || dayPhone >= 10 || hourIp >= 20) throw new HttpException({ code: "SMS_RATE_LIMITED" }, HttpStatus.TOO_MANY_REQUESTS);
    try { const result = await this.provider.send(phone); await this.audit(phone, ip, result.ok ? "SEND_SUCCESS" : "SEND_FAILED", result.reason); if (!result.ok) throw new ServiceUnavailableException("短信发送暂时不可用"); return { success: true, cooldownSeconds: 60, expiresIn: 300 }; }
    catch (error) { if (!(error instanceof ServiceUnavailableException)) await this.audit(phone, ip, "SEND_FAILED", "PROVIDER_EXCEPTION"); throw error instanceof ServiceUnavailableException ? error : new ServiceUnavailableException("短信发送暂时不可用"); }
  }
  async verify(phone: string, code: string, ip: string) {
    const { phoneHash } = this.identities(phone, ip), now = Date.now();
    const codeFingerprint = createHash("sha256").update(`${process.env.JWT_SECRET || "local-only"}:sms-code:${phone}:${code}`).digest("hex");
    const [failures, consumed] = await Promise.all([this.prisma.smsAuthenticationEvent.count({ where: { phoneHash, event: "VERIFY_FAILED", createdAt: { gte: new Date(now - 300_000) } } }), this.prisma.smsAuthenticationEvent.findFirst({ where: { phoneHash, event: "VERIFY_SUCCESS", reasonCode: `PASS:${codeFingerprint}` } })]);
    if (failures >= 5) throw new HttpException({ code: "SMS_VERIFY_COOLDOWN", retryAfter: 300 }, HttpStatus.TOO_MANY_REQUESTS);
    if (consumed) throw new BadRequestException("验证码错误或已过期");
    try { const result = await this.provider.verify(phone, code); await this.audit(phone, ip, result.ok ? "VERIFY_SUCCESS" : "VERIFY_FAILED", result.ok ? `PASS:${codeFingerprint}` : result.reason); if (!result.ok) throw new BadRequestException("验证码错误或已过期"); return true; }
    catch (error) { if (error instanceof BadRequestException) throw error; await this.audit(phone, ip, "VERIFY_FAILED", "PROVIDER_EXCEPTION"); throw new ServiceUnavailableException("验证码校验暂时不可用"); }
  }
  async health() { const [send, verify] = await Promise.all(["SEND", "VERIFY"].map(prefix => this.prisma.smsAuthenticationEvent.findFirst({ where: { event: { startsWith: prefix } }, orderBy: { createdAt: "desc" }, select: { event: true, createdAt: true } }))); const configured = (key: string) => process.env[key] ? "CONFIGURED" : "MISSING"; return { provider: this.provider.name, mode: this.provider.name === "MOCK" ? "MOCK" : "REAL", credentials: configured("ALIYUN_ACCESS_KEY_ID"), signName: configured("ALIYUN_SMS_SIGN_NAME"), templateCode: configured("ALIYUN_SMS_TEMPLATE_CODE"), lastSend: send, lastVerify: verify }; }
  private identities(phone: string, ip: string) { const salt = process.env.JWT_SECRET || "local-only"; return { phoneHash: createHash("sha256").update(`${salt}:phone:${phone}`).digest("hex"), ipHash: createHash("sha256").update(`${salt}:ip:${ip || "unknown"}`).digest("hex") }; }
  private audit(phone: string, ip: string, event: string, reasonCode?: string) { const ids = this.identities(phone, ip); return this.prisma.smsAuthenticationEvent.create({ data: { ...ids, phoneMasked: `${phone.slice(0, 3)}****${phone.slice(-4)}`, event, provider: this.provider.name, reasonCode: reasonCode?.slice(0, 80) } }); }
}
