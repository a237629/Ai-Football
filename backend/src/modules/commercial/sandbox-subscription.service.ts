import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { PLAN_ORDER, type MembershipPlan } from "./commercial.constants";
import { addBillingPeriod } from "./commerce.types";
import { EntitlementService } from "./entitlement.service";
import { MembershipProjectionService } from "./membership-projection.service";
import { OrderStateMachine } from "./order-state-machine.service";

@Injectable()
export class SandboxSubscriptionService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService, private readonly entitlements: EntitlementService, private readonly projection: MembershipProjectionService, private readonly states: OrderStateMachine) {}

  private requireSandbox() { if ((this.config.get<string>("PAYMENT_MODE") ?? "SANDBOX") !== "SANDBOX") throw new NotFoundException("SANDBOX_PAYMENT_DISABLED"); }

  async createOrder(userId: number, productCode: string, clientAmount?: number) {
    this.requireSandbox();
    const product = await this.prisma.subscriptionProduct.findUnique({ where: { code: productCode } });
    if (!product || !product.active || product.plan === "FREE") throw new BadRequestException("INVALID_SUBSCRIPTION_PRODUCT");
    const now = new Date(), currentPlan = await this.entitlements.plan(userId), newPlan = product.plan as MembershipPlan;
    if (PLAN_ORDER[newPlan] < PLAN_ORDER[currentPlan]) throw new BadRequestException("PLAN_DOWNGRADE_NOT_SUPPORTED");
    const sameTier = await this.prisma.subscription.findFirst({ where: { userId, plan: newPlan, status: "ACTIVE", currentPeriodEnd: { gt: now } } });
    const commercialAction = sameTier ? "RENEWAL" : PLAN_ORDER[newPlan] > PLAN_ORDER[currentPlan] ? "UPGRADE" : "PURCHASE";
    const order = await this.prisma.$transaction(async tx => {
      const created = await tx.subscriptionOrder.create({ data: { orderNo: `SBX-${Date.now()}-${randomUUID().slice(0, 8)}`, userId, productId: product.id, amount: product.amount, clientAmount: Number.isFinite(clientAmount) ? Math.trunc(clientAmount!) : null, currency: product.currency, status: "CREATED", commercialAction, expiresAt: new Date(now.getTime() + 30 * 60_000), sandbox: true } });
      return this.states.transition(created.id, "PENDING_PAYMENT", { source: "CREATE_ORDER" }, tx);
    });
    return this.order(order, product.code);
  }

  async pay(userId: number, orderNo: string, eventId?: string) {
    this.requireSandbox();
    const paymentEventId = eventId || `sandbox-paid-${orderNo}`;
    try {
      const result = await this.prisma.$transaction(async tx => {
        const order = await tx.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true, subscription: true } });
        if (!order || order.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND");
        if (order.status === "PAID" && order.subscription) return { duplicate: true, order, subscription: order.subscription, previousPlan: order.product.plan, action: order.commercialAction };
        if (order.status !== "PENDING_PAYMENT") throw new BadRequestException("ORDER_NOT_PAYABLE");
        const existing = await tx.paymentEvent.findUnique({ where: { provider_eventId: { provider: "SANDBOX", eventId: paymentEventId } } });
        if (existing) {
          if (existing.orderId !== order.id) throw new ConflictException("PAYMENT_EVENT_ORDER_MISMATCH");
          return { duplicate: true, order, subscription: order.subscription, previousPlan: order.product.plan, action: order.commercialAction };
        }
        await tx.paymentEvent.create({ data: { provider: "SANDBOX", eventId: paymentEventId, orderId: order.id, eventType: "PAYMENT_SUCCEEDED", processed: false, payload: { productCode: order.product.code, authoritativeAmount: order.amount, ignoredClientAmount: order.clientAmount } } });
        const now = new Date();
        const prior = await tx.subscription.findMany({ where: { userId, status: "ACTIVE", currentPeriodEnd: { gt: now } }, orderBy: { currentPeriodEnd: "desc" } });
        const previousPlan = prior.filter(row => row.plan in PLAN_ORDER).sort((a, b) => PLAN_ORDER[b.plan as MembershipPlan] - PLAN_ORDER[a.plan as MembershipPlan])[0]?.plan as MembershipPlan | undefined ?? "FREE";
        const same = prior.find(row => row.plan === order.product.plan);
        let subscription;
        let previousPeriodEnd: Date | null = null;
        if (same) {
          previousPeriodEnd = same.currentPeriodEnd;
          const base = same.currentPeriodEnd > now ? same.currentPeriodEnd : now;
          const newEnd = addBillingPeriod(base, order.product.billingPeriod);
          subscription = await tx.subscription.update({ where: { id: same.id }, data: { productId: order.productId, lastOrderId: order.id, status: "ACTIVE", currentPeriodEnd: newEnd, endsAt: newEnd, cancelAtPeriodEnd: false, cancelledAt: null } });
        } else {
          const newEnd = addBillingPeriod(now, order.product.billingPeriod);
          subscription = await tx.subscription.create({ data: { userId, productId: order.productId, orderId: order.id, lastOrderId: order.id, plan: order.product.plan, status: "ACTIVE", startsAt: now, endsAt: newEnd, currentPeriodStart: now, currentPeriodEnd: newEnd, sourcePaymentProvider: "SANDBOX", sandbox: true } });
        }
        await this.states.transition(order.id, "PAID", { provider: "SANDBOX", eventId: paymentEventId }, tx);
        await tx.subscriptionOrder.update({ where: { id: order.id }, data: { paidAt: now, subscriptionId: subscription.id } });
        if (previousPlan !== order.product.plan) await tx.subscriptionUpgrade.create({ data: { userId, orderId: order.id, previousPlan, newPlan: order.product.plan, previousPeriodEnd: prior.find(row => row.plan === previousPlan)?.currentPeriodEnd ?? null, newPeriodEnd: subscription.currentPeriodEnd } });
        await tx.subscriptionAuditLog.create({ data: { userId, subscriptionId: subscription.id, orderId: order.id, action: same ? "SUBSCRIPTION_RENEWED" : previousPlan === "FREE" ? "SUBSCRIPTION_ACTIVATED" : "SUBSCRIPTION_UPGRADED", previousState: { plan: previousPlan, periodEnd: previousPeriodEnd }, newState: { plan: subscription.plan, periodEnd: subscription.currentPeriodEnd }, context: { provider: "SANDBOX" } } });
        await this.projection.rebuild(userId, tx, now);
        await tx.paymentEvent.update({ where: { provider_eventId: { provider: "SANDBOX", eventId: paymentEventId } }, data: { processed: true, processedAt: now } });
        return { duplicate: false, order: { ...order, status: "PAID", subscriptionId: subscription.id }, subscription, previousPlan, action: order.commercialAction };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      await this.entitlements.invalidate(userId);
      return { idempotent: result.duplicate, order: this.order(result.order, result.order.product.code), membership: await this.entitlements.snapshot(userId), upgrade: { previousPlan: result.previousPlan, newPlan: result.order.product.plan, upgradeAt: new Date().toISOString(), action: result.action } };
    } catch (error) {
      if (this.retryable(error)) {
        const paid = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true, subscription: true } });
        if (paid?.userId === userId && paid.status === "PAID" && paid.subscription) return { idempotent: true, order: this.order(paid, paid.product.code), membership: await this.entitlements.snapshot(userId), upgrade: { previousPlan: paid.product.plan, newPlan: paid.product.plan, upgradeAt: paid.paidAt?.toISOString() ?? new Date().toISOString(), action: paid.commercialAction } };
      }
      throw error;
    }
  }

  async refund(userId: number, orderNo: string, eventId?: string) {
    this.requireSandbox(); const refundEventId = eventId || `sandbox-refund-${orderNo}`;
    const result = await this.prisma.$transaction(async tx => {
      const order = await tx.subscriptionOrder.findUnique({ where: { orderNo }, include: { subscription: true, product: true } });
      if (!order || order.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND");
      if (order.status === "REFUNDED") return { duplicate: true, order };
      if (order.status !== "PAID" || !order.subscription) throw new BadRequestException("ORDER_NOT_REFUNDABLE");
      const existing = await tx.paymentEvent.findUnique({ where: { provider_eventId: { provider: "SANDBOX", eventId: refundEventId } } });
      if (existing) return { duplicate: true, order };
      await tx.paymentEvent.create({ data: { provider: "SANDBOX", eventId: refundEventId, orderId: order.id, eventType: "REFUND_SUCCEEDED", payload: { amount: order.amount }, processed: false } });
      await this.states.transition(order.id, "REFUND_PENDING", { provider: "SANDBOX" }, tx);
      await this.states.transition(order.id, "REFUNDED", { provider: "SANDBOX", eventId: refundEventId }, tx);
      await tx.subscription.update({ where: { id: order.subscription.id }, data: { status: "REFUNDED", cancelledAt: new Date() } });
      await tx.subscriptionOrder.update({ where: { id: order.id }, data: { refundedAt: new Date() } });
      await tx.subscriptionAuditLog.create({ data: { userId, subscriptionId: order.subscription.id, orderId: order.id, action: "SUBSCRIPTION_REFUNDED", previousState: { status: order.subscription.status }, newState: { status: "REFUNDED" }, context: { provider: "SANDBOX", amount: order.amount } } });
      const membership = await this.projection.rebuild(userId, tx);
      await tx.paymentEvent.update({ where: { provider_eventId: { provider: "SANDBOX", eventId: refundEventId } }, data: { processed: true, processedAt: new Date() } });
      return { duplicate: false, order, membership };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await this.entitlements.invalidate(userId); return { idempotent: result.duplicate, orderNo, status: "REFUNDED", membership: await this.entitlements.snapshot(userId) };
  }

  async cancelSubscription(userId: number) { return this.changeCancellation(userId, true); }
  async resumeSubscription(userId: number) { return this.changeCancellation(userId, false); }
  private async changeCancellation(userId: number, cancel: boolean) {
    const now = new Date(), plan = await this.entitlements.plan(userId);
    const subscription = await this.prisma.subscription.findFirst({ where: { userId, plan, status: "ACTIVE", currentPeriodEnd: { gt: now } }, orderBy: { currentPeriodEnd: "desc" } });
    if (!subscription) throw new NotFoundException("ACTIVE_SUBSCRIPTION_NOT_FOUND");
    if (subscription.cancelAtPeriodEnd === cancel) return this.subscription(subscription);
    const updated = await this.prisma.$transaction(async tx => {
      const row = await tx.subscription.update({ where: { id: subscription.id }, data: { cancelAtPeriodEnd: cancel, cancelledAt: cancel ? now : null } });
      await tx.subscriptionAuditLog.create({ data: { userId, subscriptionId: row.id, action: cancel ? "CANCEL_AT_PERIOD_END_SET" : "SUBSCRIPTION_RESUMED", previousState: { cancelAtPeriodEnd: !cancel }, newState: { cancelAtPeriodEnd: cancel } } });
      return row;
    });
    await this.entitlements.invalidate(userId); return this.subscription(updated);
  }

  async cancelOrder(userId: number, orderNo: string) { const row=await this.terminalOrder(userId, orderNo, "CANCELLED");return{orderNo:row.orderNo,status:row.status}; }
  async failOrder(userId: number, orderNo: string) { this.requireSandbox(); return this.terminalOrder(userId, orderNo, "FAILED"); }
  private async terminalOrder(userId: number, orderNo: string, state: "CANCELLED" | "FAILED") { const order = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo } }); if (!order || order.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND"); return this.prisma.$transaction(tx => this.states.transition(order.id, state, { source: "USER_ACTION" }, tx)); }

  async overview(userId: number) {
    const now = new Date(), membership = await this.entitlements.snapshot(userId);
    const active = await this.prisma.subscription.findFirst({ where: { userId, plan: membership.plan, status: "ACTIVE", currentPeriodEnd: { gt: now } }, include: { product: true }, orderBy: { currentPeriodEnd: "desc" } });
    return { ...membership, subscription: active ? this.subscription(active) : null, paymentMode: this.config.get<string>("PAYMENT_MODE") ?? "SANDBOX" };
  }
  async orders(userId: number) { const rows = await this.prisma.subscriptionOrder.findMany({ where: { userId }, include: { product: true }, orderBy: { createdAt: "desc" } }); return rows.map(row => this.order(row, row.product.code)); }
  async orderByNo(userId: number, orderNo: string) { const row = await this.prisma.subscriptionOrder.findUnique({ where: { orderNo }, include: { product: true } }); if (!row || row.userId !== userId) throw new NotFoundException("ORDER_NOT_FOUND"); return this.order(row, row.product.code); }
  private retryable(error: unknown) { return error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code) || error instanceof ConflictException; }
  private subscription(row: any) { return { id: row.id.toString(), plan: row.plan, status: row.status, productCode: row.product?.code ?? null, currentPeriodStart: row.currentPeriodStart.toISOString(), currentPeriodEnd: row.currentPeriodEnd.toISOString(), cancelAtPeriodEnd: row.cancelAtPeriodEnd, cancelledAt: row.cancelledAt?.toISOString() ?? null, sourcePaymentProvider: row.sourcePaymentProvider }; }
  private order(row: any, productCode: string) { return { orderNo: row.orderNo, productCode, amount: row.amount, price: row.amount / 100, currency: row.currency, status: row.status, commercialAction: row.commercialAction, sandbox: row.sandbox, clientAmountIgnored: row.clientAmount != null && row.clientAmount !== row.amount, subscriptionId: row.subscriptionId?.toString() ?? null, createdAt: row.createdAt.toISOString(), paidAt: row.paidAt?.toISOString() ?? null, refundedAt: row.refundedAt?.toISOString() ?? null }; }
}
