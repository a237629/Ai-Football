import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { PLAN_ORDER, type MembershipPlan } from "./commercial.constants";
import { addBillingPeriod } from "./commerce.types";
import { EntitlementService } from "./entitlement.service";
import { MembershipProjectionService } from "./membership-projection.service";
import { OrderStateMachine } from "./order-state-machine.service";
import { CommercialAnalyticsService } from "./commercial-analytics.service";
import { PaidBetaConfigService } from "./paid-beta-config.service";
import { PaidBetaCapacityService } from "./paid-beta-capacity.service";

const MANUAL_PRODUCTS = new Set(["PRO_MONTHLY", "PRO_PLUS_MONTHLY"]);
const ISSUE_TYPES = new Set(["POSSIBLE_PAYMENT_CONFLICT", "DUPLICATE_PAYMENT", "AMOUNT_MISMATCH", "PAYMENT_NOT_FOUND", "OTHER"]);
const CANCEL_REASONS = new Set(["PAYMENT_NOT_FOUND", "USER_CANCELLED", "DUPLICATE_ORDER", "OTHER"]);
const REFUND_REASONS = new Set(["USER_REQUEST", "DUPLICATE_PAYMENT", "AMOUNT_ERROR", "SERVICE_ISSUE", "OTHER"]);

@Injectable()
export class ManualAlipayPaymentAdapter {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService, private readonly entitlements: EntitlementService, private readonly projection: MembershipProjectionService, private readonly states: OrderStateMachine, private readonly analytics: CommercialAnalyticsService, @Optional() private readonly betaConfig?: PaidBetaConfigService, @Optional() private readonly betaCapacity?: PaidBetaCapacityService) {}

  enabled() { return (this.config.get<string>("PAYMENT_MODE") ?? "SANDBOX") === "ALIPAY_MANUAL"; }
  private requireEnabled() { if (!this.enabled()) throw new NotFoundException("ALIPAY_MANUAL_PAYMENT_DISABLED"); }

  async createOrder(userId: number, productCode: string) {
    this.requireEnabled();
    if (!MANUAL_PRODUCTS.has(productCode)) throw new BadRequestException("PRODUCT_NOT_AVAILABLE_FOR_MANUAL_PAYMENT");
    const [product,user] = await Promise.all([this.prisma.subscriptionProduct.findUnique({ where: { code: productCode } }),this.prisma.user.findUnique({where:{id:userId},select:{cohort:true,role:true}})]);
    if (!product || !product.active || product.plan === "FREE") throw new BadRequestException("INVALID_SUBSCRIPTION_PRODUCT");
    if(!user)throw new NotFoundException("USER_NOT_FOUND");
    const internal=user.cohort==="INTERNAL_TEST"||user.role==="ADMIN";
    const paidBetaEnabled=this.betaConfig?.enabled()??(this.config.get<string>("PAID_BETA_ENABLED")??"false").toLowerCase()==="true";
    if(!internal&&(user.cohort!=="PAID_BETA"||!paidBetaEnabled))throw new ForbiddenException("PAID_BETA_NOT_AVAILABLE");
    const now = new Date();
    const existing=await this.prisma.subscriptionOrder.findFirst({where:{userId,productId:product.id,paymentProvider:"ALIPAY_MANUAL",status:{in:["PENDING_PAYMENT","WAITING_MANUAL_CONFIRMATION"]}},include:{product:true,paymentQrCode:true},orderBy:{createdAt:"desc"}});
    if(existing?.status==="WAITING_MANUAL_CONFIRMATION")return{...this.publicOrder(existing),reused:true};
    if(existing?.status==="PENDING_PAYMENT"&&existing.expiresAt&&existing.expiresAt>now)return{...this.publicOrder(existing),reused:true};
    if(existing?.status==="PENDING_PAYMENT"){
      await this.prisma.$transaction(async tx=>{await this.states.transition(existing.id,"EXPIRED",{source:"MANUAL_PAYMENT_TTL"},tx);await this.analytics.order("PAYMENT_EXPIRED",existing,product.code,undefined,tx)});
    }
    const qrRows = await this.prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", productId: product.id, status: "ACTIVE", amount: product.amount, currency: product.currency,isTest:internal }, orderBy: [{ priority: "desc" }, { updatedAt: "desc" }] });
    if(qrRows.length!==1)throw new ConflictException(qrRows.length?"MULTIPLE_ACTIVE_PAYMENT_QRS":"ACTIVE_PAYMENT_QR_NOT_AVAILABLE");
    const qr=qrRows[0];
    const currentPlan = await this.entitlements.plan(userId), newPlan = product.plan as MembershipPlan;
    if (PLAN_ORDER[newPlan] < PLAN_ORDER[currentPlan]) throw new BadRequestException("PLAN_DOWNGRADE_NOT_SUPPORTED");
    const sameTier = await this.prisma.subscription.findFirst({ where: { userId, plan: newPlan, status: "ACTIVE", currentPeriodEnd: { gt: now } } });
    const commercialAction = sameTier ? "RENEWAL" : PLAN_ORDER[newPlan] > PLAN_ORDER[currentPlan] ? "UPGRADE" : "PURCHASE";
    const order = await this.prisma.$transaction(async tx => {
      const created = await tx.subscriptionOrder.create({ data: { orderNo: `ALM-${Date.now()}-${randomUUID().slice(0, 8)}`, userId, productId: product.id, amount: product.amount, currency: product.currency, status: "CREATED", commercialAction, expiresAt: new Date(now.getTime() + 30 * 60_000), sandbox: false, paymentProvider: "ALIPAY_MANUAL", paymentQrCodeId: qr.id } });
      return this.states.transition(created.id, "PENDING_PAYMENT", { source: "ALIPAY_MANUAL_CREATE" }, tx);
    });
    await this.analytics.order("ORDER_CREATED",order,product.code,{commercialAction});
    return this.publicOrder({ ...order, product, paymentQrCode: qr });
  }

  async configFor(userId:number){const user=await this.prisma.user.findUniqueOrThrow({where:{id:userId},select:{cohort:true,role:true}}),paidBetaEnabled=this.betaConfig?.enabled()??(this.config.get<string>("PAID_BETA_ENABLED")??"false").toLowerCase()==="true",internal=user.cohort==="INTERNAL_TEST"||user.role==="ADMIN",capacity=this.betaCapacity?await this.betaCapacity.snapshot():null;return{paymentMode:this.enabled()?"ALIPAY_MANUAL":"SANDBOX",paidBetaEnabled,cohort:user.cohort,purchaseAllowed:internal||(user.cohort==="PAID_BETA"&&paidBetaEnabled),capacity,service:this.serviceWindow()}}

  async getOrder(userId: number, orderNo: string) {
    const order = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true, paymentQrCode: true } });
    if (!order || order.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND");
    return { ...this.publicOrder(order), service: this.serviceWindow() };
  }

  async submit(userId: number, orderNo: string) {
    this.requireEnabled();
    const result = await this.prisma.$transaction(async tx => {
      const order = await tx.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true, paymentQrCode: true } });
      if (!order || order.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND");
      if (order.paymentProvider !== "ALIPAY_MANUAL") throw new BadRequestException("NOT_MANUAL_PAYMENT_ORDER");
      if (order.status === "WAITING_MANUAL_CONFIRMATION") return order;
      if (order.status !== "PENDING_PAYMENT") throw new BadRequestException("ORDER_NOT_SUBMITTABLE");
      const submittedAt = order.submittedAt ?? new Date();
      await this.states.transition(order.id, "WAITING_MANUAL_CONFIRMATION", { source: "USER_PAYMENT_DECLARATION" }, tx);
      return tx.subscriptionOrder.update({ where: { id: order.id }, data: { submittedAt } , include: { product: true, paymentQrCode: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await this.analytics.order("MANUAL_PAYMENT_SUBMITTED",result,result.product.code);
    return { ...this.publicOrder(result), confirmation: this.serviceWindow() };
  }

  async waiting() {
    const rows = await this.prisma.subscriptionOrder.findMany({ where: { paymentProvider: "ALIPAY_MANUAL", status: "WAITING_MANUAL_CONFIRMATION" }, include: { product: true, user: { select: { username: true, nickname: true, avatar: true } } }, orderBy: { submittedAt: "asc" } });
    return rows.map(row => ({ orderNo: row.orderNo, user: { name: row.user.nickname || row.user.username, avatar: row.user.avatar }, product: row.product.plan, amount: row.amount, price: row.amount / 100, currency: row.currency, submittedAt: row.submittedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), status: row.status, reviewCount: row.reviewCount, conflictStatus: row.conflictStatus }));
  }

  async allOrders() {
    const rows = await this.prisma.subscriptionOrder.findMany({ where: { paymentProvider: "ALIPAY_MANUAL" }, include: { product: true, user: { select: { username: true, nickname: true, avatar: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
    return rows.map(row => ({ orderNo: row.orderNo, user: { name: row.user.nickname || row.user.username, avatar: row.user.avatar }, product: row.product.plan, amount: row.amount, price: row.amount / 100, status: row.status, submittedAt: row.submittedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), paidAt: row.paidAt?.toISOString() ?? null }));
  }

  async confirm(adminUserId: number, orderNo: string) {
    try {
    const result = await this.prisma.$transaction(async tx => {
      const order = await tx.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true, subscription: true, manualConfirmation: true,manualIssues:{where:{status:"OPEN",type:{in:["AMOUNT_MISMATCH","DUPLICATE_PAYMENT"]}}} } });
      if (!order) throw new NotFoundException("ORDER_NOT_FOUND");
      if (order.status === "PAID" && order.manualConfirmation) return { duplicate: true, order, subscription: order.subscription };
      if (order.status !== "WAITING_MANUAL_CONFIRMATION") throw new BadRequestException("ORDER_NOT_WAITING_CONFIRMATION");
      if (!MANUAL_PRODUCTS.has(order.product.code) || !order.product.active || order.product.billingPeriod !== "MONTH") throw new BadRequestException("INVALID_SUBSCRIPTION_PRODUCT");
      if (order.amount !== order.product.amount || order.currency !== order.product.currency) throw new ConflictException("ORDER_AMOUNT_OR_CURRENCY_MISMATCH");
      if(order.manualIssues.length)throw new ConflictException("OPEN_PAYMENT_ISSUE_BLOCKS_CONFIRMATION");
      const now = new Date();
      await tx.manualPaymentConfirmation.create({ data: { orderId: order.id, userId: order.userId, amount: order.amount, confirmedBy: adminUserId, confirmedAt: now } });
      await tx.paymentEvent.create({ data: { provider: "ALIPAY_MANUAL", eventId: `manual-confirm-${order.id}`, orderId: order.id, eventType: "PAYMENT_MANUALLY_CONFIRMED", payload: { authoritativeAmount: order.amount, confirmedBy: adminUserId }, processed: false } });
      const prior = await tx.subscription.findMany({ where: { userId: order.userId, status: "ACTIVE", currentPeriodEnd: { gt: now } }, orderBy: { currentPeriodEnd: "desc" } });
      const previousPlan = prior.filter(row => row.plan in PLAN_ORDER).sort((a, b) => PLAN_ORDER[b.plan as MembershipPlan] - PLAN_ORDER[a.plan as MembershipPlan])[0]?.plan as MembershipPlan | undefined ?? "FREE";
      const same = prior.find(row => row.plan === order.product.plan);
      let subscription;
      if (same) {
        const base = same.currentPeriodEnd > now ? same.currentPeriodEnd : now;
        const end = addBillingPeriod(base, order.product.billingPeriod);
        subscription = await tx.subscription.update({ where: { id: same.id }, data: { productId: order.productId, lastOrderId: order.id, status: "ACTIVE", currentPeriodEnd: end, endsAt: end, cancelAtPeriodEnd: false, cancelledAt: null, sourcePaymentProvider: "ALIPAY_MANUAL", sandbox: false } });
      } else {
        const end = addBillingPeriod(now, order.product.billingPeriod);
        subscription = await tx.subscription.create({ data: { userId: order.userId, productId: order.productId, orderId: order.id, lastOrderId: order.id, plan: order.product.plan, status: "ACTIVE", startsAt: now, endsAt: end, currentPeriodStart: now, currentPeriodEnd: end, sourcePaymentProvider: "ALIPAY_MANUAL", sandbox: false } });
      }
      await this.states.transition(order.id, "PAID", { provider: "ALIPAY_MANUAL", confirmedBy: adminUserId }, tx);
      await tx.subscriptionOrder.update({ where: { id: order.id }, data: { paidAt: now, subscriptionId: subscription.id } });
      if (previousPlan !== order.product.plan) await tx.subscriptionUpgrade.create({ data: { userId: order.userId, orderId: order.id, previousPlan, newPlan: order.product.plan, previousPeriodEnd: prior.find(row => row.plan === previousPlan)?.currentPeriodEnd ?? null, newPeriodEnd: subscription.currentPeriodEnd } });
      await tx.subscriptionAuditLog.create({ data: { userId: order.userId, subscriptionId: subscription.id, orderId: order.id, action: same ? "SUBSCRIPTION_RENEWED" : previousPlan === "FREE" ? "SUBSCRIPTION_ACTIVATED" : "SUBSCRIPTION_UPGRADED", previousState: { plan: previousPlan, periodEnd: same?.currentPeriodEnd ?? null }, newState: { plan: subscription.plan, periodEnd: subscription.currentPeriodEnd }, context: { provider: "ALIPAY_MANUAL", confirmedBy: adminUserId } } });
      await this.projection.rebuild(order.userId, tx, now);
      await tx.notification.create({ data: { userId: order.userId, type: "MEMBERSHIP_ACTIVATED", title: `${order.product.plan.replace("PRO_PLUS", "PRO+")}会员已开通`, content: `您的会员已成功开通，有效期至 ${subscription.currentPeriodEnd.toISOString().slice(0, 10)}。` } });
      await tx.paymentAdminAction.create({ data: { adminUserId, orderId: order.id, action: "CONFIRM_PAYMENT", context: { amount: order.amount } } });
      await tx.paymentEvent.update({ where: { provider_eventId: { provider: "ALIPAY_MANUAL", eventId: `manual-confirm-${order.id}` } }, data: { processed: true, processedAt: now } });
      return { duplicate: false, order, subscription };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await this.entitlements.invalidate(result.order.userId);
    await this.analytics.order("PAYMENT_CONFIRMED",result.order,result.order.product.code);
    if(result.order.commercialAction==="RENEWAL")await this.analytics.order("RENEWAL_CONFIRMED",result.order,result.order.product.code);
    return { idempotent: result.duplicate, orderNo, status: "PAID", membership: await this.entitlements.snapshot(result.order.userId), currentPeriodEnd: result.subscription?.currentPeriodEnd.toISOString() };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code) || error instanceof ConflictException) {
        const paid = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo }, include: { subscription: true } });
        if (paid?.status === "PAID" && paid.subscription) {
          await this.entitlements.invalidate(paid.userId);
          return { idempotent: true, orderNo, status: "PAID", membership: await this.entitlements.snapshot(paid.userId), currentPeriodEnd: paid.subscription.currentPeriodEnd.toISOString() };
        }
      }
      throw error;
    }
  }

  async reviewed(adminUserId: number, orderNo: string) {
    const order = await this.findWaiting(orderNo);
    await this.prisma.$transaction(async tx => {
      await tx.subscriptionOrder.update({ where: { id: order.id }, data: { lastReviewedAt: new Date(), reviewCount: { increment: 1 } } });
      await tx.paymentAdminAction.create({ data: { adminUserId, orderId: order.id, action: "PAYMENT_NOT_FOUND" } });
    });
    return { orderNo, status: "WAITING_MANUAL_CONFIRMATION" };
  }

  async cancel(adminUserId: number, orderNo: string, reason: string) {
    if (!CANCEL_REASONS.has(reason)) throw new BadRequestException("INVALID_CANCEL_REASON");
    const order = await this.findWaiting(orderNo);
    await this.prisma.$transaction(async tx => {
      await this.states.transition(order.id, "CANCELLED", { internalReason: reason, adminUserId }, tx);
      await tx.paymentAdminAction.create({ data: { adminUserId, orderId: order.id, action: "CANCEL_ORDER", context: { reason } } });
    });
    await this.analytics.order("PAYMENT_CANCELLED",order,(await this.prisma.subscriptionProduct.findUniqueOrThrow({where:{id:order.productId},select:{code:true}})).code,{reason});
    return { orderNo, status: "CANCELLED" };
  }

  async issue(adminUserId: number, orderNo: string, type: string, notes?: string) {
    if (!ISSUE_TYPES.has(type)) throw new BadRequestException("INVALID_MANUAL_PAYMENT_ISSUE");
    const order = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo } });
    if (!order) throw new NotFoundException("ORDER_NOT_FOUND");
    const issue = await this.prisma.$transaction(async tx => {
      const row = await tx.manualPaymentIssue.create({ data: { orderId: order.id, userId: order.userId, type, notes } });
      await tx.subscriptionOrder.update({ where: { id: order.id }, data: { conflictStatus: type } });
      await tx.paymentAdminAction.create({ data: { adminUserId, orderId: order.id, action: "MARK_PAYMENT_ISSUE", context: { type, ...(notes ? { notes } : {}) } } });
      return row;
    });
    return { id: issue.id.toString(), type, status: issue.status };
  }

  async refund(adminUserId: number, orderNo: string, reason: string, notes?: string) {
    if(!REFUND_REASONS.has(reason))throw new BadRequestException("INVALID_REFUND_REASON");
    const result = await this.prisma.$transaction(async tx => {
      const order = await tx.subscriptionOrder.findUnique({ where: { orderNo }, include: { subscription: true } });
      if (!order) throw new NotFoundException("ORDER_NOT_FOUND");
      if (order.status === "REFUNDED") return { duplicate: true, order };
      if (order.status !== "PAID" || !order.subscription) throw new BadRequestException("ORDER_NOT_REFUNDABLE");
      await tx.manualRefundConfirmation.create({ data: { orderId: order.id, userId: order.userId, amount: order.amount, reason, confirmedBy: adminUserId, notes } });
      await this.states.transition(order.id, "REFUND_PENDING", { provider: "ALIPAY_MANUAL", adminUserId }, tx);
      await this.states.transition(order.id, "REFUNDED", { provider: "ALIPAY_MANUAL", adminUserId }, tx);
      const renewalAudit = await tx.subscriptionAuditLog.findFirst({ where: { orderId: order.id, action: "SUBSCRIPTION_RENEWED" }, orderBy: { createdAt: "desc" } });
      const previousPeriodEnd = renewalAudit?.previousState && typeof renewalAudit.previousState === "object" && !Array.isArray(renewalAudit.previousState) ? (renewalAudit.previousState as Record<string, unknown>).periodEnd : null;
      if (typeof previousPeriodEnd === "string" && !Number.isNaN(new Date(previousPeriodEnd).getTime())) {
        const restoredEnd = new Date(previousPeriodEnd);
        await tx.subscription.update({ where: { id: order.subscription.id }, data: { status: restoredEnd > new Date() ? "ACTIVE" : "EXPIRED", currentPeriodEnd: restoredEnd, endsAt: restoredEnd, cancelledAt: null } });
      } else {
        await tx.subscription.update({ where: { id: order.subscription.id }, data: { status: "REFUNDED", cancelledAt: new Date() } });
      }
      await tx.subscriptionOrder.update({ where: { id: order.id }, data: { refundedAt: new Date() } });
      await tx.subscriptionAuditLog.create({ data: { userId: order.userId, subscriptionId: order.subscription.id, orderId: order.id, action: "SUBSCRIPTION_REFUNDED", previousState: { status: order.subscription.status, periodEnd: order.subscription.currentPeriodEnd }, newState: { restoredPeriodEnd: typeof previousPeriodEnd === "string" ? previousPeriodEnd : null, refundedOrder: orderNo }, context: { provider: "ALIPAY_MANUAL", adminUserId, amount: order.amount, reason } } });
      await this.projection.rebuild(order.userId, tx);
      await tx.paymentAdminAction.create({ data: { adminUserId, orderId: order.id, action: "CONFIRM_REFUND", context: { reason, amount: order.amount } } });
      return { duplicate: false, order };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await this.entitlements.invalidate(result.order.userId);
    const product=await this.prisma.subscriptionProduct.findUniqueOrThrow({where:{id:result.order.productId},select:{code:true}});await this.analytics.order("REFUND_CONFIRMED",result.order,product.code,{reason});
    return { idempotent: result.duplicate, orderNo, status: "REFUNDED", membership: await this.entitlements.snapshot(result.order.userId) };
  }

  async listQr() { const rows = await this.prisma.paymentQrCode.findMany({ include: { product: true }, orderBy: [{ productId: "asc" }, { priority: "desc" }] }); return rows.map(this.qr); }
  async addQr(adminUserId: number, productCode: string, imageUrl: string, status = "STANDBY", priority = 0,isTest=false) {
    if (!MANUAL_PRODUCTS.has(productCode)) throw new BadRequestException("INVALID_QR_PRODUCT");
    if (!["ACTIVE", "STANDBY", "INACTIVE"].includes(status)) throw new BadRequestException("INVALID_QR_STATUS");
    const product = await this.prisma.subscriptionProduct.findUnique({ where: { code: productCode } });
    if (!product) throw new NotFoundException("PRODUCT_NOT_FOUND");
    const row = await this.prisma.$transaction(async tx => {
      if (status === "ACTIVE") await tx.paymentQrCode.updateMany({ where: { provider: "ALIPAY_MANUAL", productId: product.id, status: "ACTIVE",isTest }, data: { status: "STANDBY" } });
      const created = await tx.paymentQrCode.create({ data: { provider: "ALIPAY_MANUAL", productId: product.id, amount: product.amount, currency: product.currency, imageUrl, status, priority,isTest } });
      await tx.paymentAdminAction.create({ data: { adminUserId, action: "UPLOAD_QR", context: { qrCodeId: created.id, productCode, status,isTest } } });
      return created;
    });
    return this.qr({ ...row, product });
  }
  async setQrStatus(adminUserId: number, id: number, status: string) {
    if (!["ACTIVE", "STANDBY", "INACTIVE"].includes(status)) throw new BadRequestException("INVALID_QR_STATUS");
    const row = await this.prisma.paymentQrCode.findUnique({ where: { id }, include: { product: true } });
    if (!row) throw new NotFoundException("QR_NOT_FOUND");
    const updated = await this.prisma.$transaction(async tx => {
      if (status === "ACTIVE") await tx.paymentQrCode.updateMany({ where: { provider: row.provider, productId: row.productId, status: "ACTIVE",isTest:row.isTest, id: { not: id } }, data: { status: "STANDBY" } });
      const value = await tx.paymentQrCode.update({ where: { id }, data: { status }, include: { product: true } });
      await tx.paymentAdminAction.create({ data: { adminUserId, action: status === "INACTIVE" ? "DISABLE_QR" : "SWITCH_QR", context: { qrCodeId: id, productCode: row.product.code, status } } });
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return this.qr(updated);
  }

  private async findWaiting(orderNo: string) { const order = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo } }); if (!order) throw new NotFoundException("ORDER_NOT_FOUND"); if (order.status !== "WAITING_MANUAL_CONFIRMATION") throw new BadRequestException("ORDER_NOT_WAITING_CONFIRMATION"); return order; }
  private publicOrder(row: any) { return { orderNo: row.orderNo, product: { code: row.product.code, plan: row.product.plan.replace("PRO_PLUS", "PRO+"), displayName: row.product.displayName }, amount: row.amount, price: row.amount / 100, currency: row.currency, qrCode: row.paymentQrCode ? { imageUrl: row.paymentQrCode.imageUrl } : null, status: row.status, submittedAt: row.submittedAt?.toISOString() ?? null, expiresAt:row.expiresAt?.toISOString()??null,createdAt: row.createdAt.toISOString() }; }
  private qr(row: any) { return { id: row.id, provider: row.provider, productCode: row.product.code, product: row.product.plan.replace("PRO_PLUS", "PRO+"), amount: row.amount, price: row.amount / 100, currency: row.currency, imageUrl: row.imageUrl, status: row.status, priority: row.priority,isTest:row.isTest, updatedAt: row.updatedAt.toISOString() }; }
  serviceWindow() { const start = this.config.get<string>("MANUAL_PAYMENT_SERVICE_START") ?? "09:00", end = this.config.get<string>("MANUAL_PAYMENT_SERVICE_END") ?? "23:30", timezone = this.config.get<string>("TIMEZONE") ?? "Asia/Shanghai"; const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()); const active = parts >= start && parts <= end; return { timezone, serviceHours: `${start}-${end}`, active, message: active ? "预计确认时间：5～15分钟" : "当前为非人工确认时段，我们将在下一确认时段优先处理。会员有效期从实际确认开通时间开始计算。" }; }
}
