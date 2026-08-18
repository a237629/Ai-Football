import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { entitlementsFor, PLAN_ORDER, type Entitlement, type MembershipPlan } from "./commercial.constants";

@Injectable()
export class EntitlementService {
  constructor(private readonly prisma: PrismaService) {}
  async plan(userId?: number | null): Promise<MembershipPlan> {
    if (!userId) return "FREE"; const now = new Date();
    const subscriptions = await this.prisma.subscription.findMany({ where: { userId, status: "ACTIVE", currentPeriodEnd: { gt: now } }, select: { plan: true } });
    const projected = subscriptions.map(row => row.plan as MembershipPlan).filter(plan => plan in PLAN_ORDER).sort((a, b) => PLAN_ORDER[b] - PLAN_ORDER[a])[0];
    if (projected) return projected;
    const membership = await this.prisma.membership.findUnique({ where: { userId } });
    if (membership && membership.status !== "EXPIRED" && (!membership.expireAt || membership.expireAt > now) && membership.plan in PLAN_ORDER) return membership.plan as MembershipPlan;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { membershipTier: true, membershipExpiresAt: true } });
    return user && (!user.membershipExpiresAt || user.membershipExpiresAt > now) && user.membershipTier in PLAN_ORDER ? user.membershipTier as MembershipPlan : "FREE";
  }
  async snapshot(userId?: number | null) { const plan = await this.plan(userId); return { plan, entitlements: Object.fromEntries(entitlementsFor(plan).map(key => [key, true])) }; }
  async has(userId: number | null | undefined, entitlement: Entitlement) { const snapshot = await this.snapshot(userId); return { ...snapshot, entitlement, allowed: Boolean(snapshot.entitlements[entitlement]) }; }
  async require(userId: number, entitlement: Entitlement) { const result = await this.has(userId, entitlement); if (!result.allowed) throw new ForbiddenException({ code: "ENTITLEMENT_REQUIRED", requiredEntitlement: entitlement, currentPlan: result.plan }); return result; }
  async invalidate(_userId: number) { return { invalidated: true }; }
}
