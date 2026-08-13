import { Injectable, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { PRODUCT_DEFINITIONS, entitlementsFor, type MembershipPlan } from "./commercial.constants";

@Injectable()
export class SubscriptionProductService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly config?: ConfigService) {}
  async onModuleInit() {
    for (const product of PRODUCT_DEFINITIONS) await this.prisma.subscriptionProduct.upsert({ where: { code: product.code }, update: { ...product, entitlements: entitlementsFor(product.plan as MembershipPlan), active: true }, create: { ...product, entitlements: entitlementsFor(product.plan as MembershipPlan), active: true } });
  }
  async products() {
    const rows = await this.prisma.subscriptionProduct.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    return rows.map(row => ({ ...row, price: row.amount / 100, savings: this.savings(row.plan, row.billingPeriod, row.amount) }));
  }
  async catalog() {
    const products = await this.products();
    const byCode = Object.fromEntries(products.map(product => [product.code, product]));
    const paymentMode = this.config?.get<string>("PAYMENT_MODE") ?? "SANDBOX";
    const manual = paymentMode === "ALIPAY_MANUAL";
    return {
      products: products.map(product => ({ ...product, purchaseEnabled: !manual || ["FREE", "PRO_MONTHLY", "PRO_PLUS_MONTHLY"].includes(product.code) })),
      tiers: { FREE: this.tier("FREE", byCode.FREE, byCode.FREE), PRO: this.tier("PRO", byCode.PRO_MONTHLY, byCode.PRO_YEARLY), PRO_PLUS: this.tier("PRO_PLUS", byCode.PRO_PLUS_MONTHLY, byCode.PRO_PLUS_YEARLY) },
      paymentEnabled: manual,
      sandboxPaymentEnabled: paymentMode === "SANDBOX",
      paymentMode,
      disclaimer: manual ? "当前使用支付宝固定金额收款码，付款后由管理员人工确认。" : "当前仅开放 Sandbox 支付验证，不接入真实支付。",
    };
  }
  private tier(plan: MembershipPlan, monthly: any, yearly: any) { return { plan, displayName: plan === "FREE" ? "免费版" : plan === "PRO_PLUS" ? "PRO+" : "PRO", positioning: monthly?.positioning ?? "", monthly: monthly?.price ?? 0, yearly: yearly?.price ?? 0, monthlyProductCode: monthly?.code ?? "FREE", yearlyProductCode: yearly?.code ?? "FREE", yearlySavings: yearly?.savings ?? 0, features: entitlementsFor(plan) }; }
  private savings(plan: string, period: string, amount: number) { if (period !== "YEAR") return 0; const monthly = PRODUCT_DEFINITIONS.find(product => product.plan === plan && product.billingPeriod === "MONTH"); return monthly ? (monthly.amount * 12 - amount) / 100 : 0; }
}
