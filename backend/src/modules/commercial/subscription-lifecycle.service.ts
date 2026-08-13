import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { PrismaService } from "../../prisma/prisma.service";
import { EntitlementService } from "./entitlement.service";
import { MembershipProjectionService } from "./membership-projection.service";
import { OrderStateMachine } from "./order-state-machine.service";

@Injectable()
export class SubscriptionLifecycleService {
  constructor(private readonly prisma: PrismaService, private readonly projection: MembershipProjectionService, private readonly entitlements: EntitlementService, private readonly states: OrderStateMachine) {}
  @Cron("0 0 * * * *") async hourly() { return this.run(new Date()); }
  async run(now: Date) {
    const subscriptions = await this.prisma.subscription.findMany({ where: { status: "ACTIVE", currentPeriodEnd: { lte: now } } });
    const orders = await this.prisma.subscriptionOrder.findMany({ where: { status: "PENDING_PAYMENT", expiresAt: { lte: now } } });
    const users = new Set<number>();
    for (const subscription of subscriptions) await this.prisma.$transaction(async tx => {
      const changed = await tx.subscription.updateMany({ where: { id: subscription.id, status: "ACTIVE", currentPeriodEnd: { lte: now } }, data: { status: "EXPIRED" } });
      if (!changed.count) return; users.add(subscription.userId);
      await tx.subscriptionAuditLog.create({ data: { userId: subscription.userId, subscriptionId: subscription.id, action: "SUBSCRIPTION_EXPIRED", previousState: { status: "ACTIVE" }, newState: { status: "EXPIRED" }, context: { schedulerNow: now.toISOString() } } });
      await this.projection.rebuild(subscription.userId, tx, now);
    });
    for (const order of orders) await this.prisma.$transaction(tx => this.states.transition(order.id, "EXPIRED", { schedulerNow: now.toISOString() }, tx));
    await Promise.all([...users].map(userId => this.entitlements.invalidate(userId)));
    return { expiredSubscriptions: subscriptions.length, expiredOrders: orders.length, projectedUsers: users.size };
  }
}
