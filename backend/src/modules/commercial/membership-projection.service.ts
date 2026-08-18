import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PLAN_ORDER, type MembershipPlan } from "./commercial.constants";
import type { DbClient } from "./commerce.types";

@Injectable()
export class MembershipProjectionService {
  constructor(private readonly prisma: PrismaService) {}
  async rebuild(userId: number, client?: DbClient, now = new Date()) {
    const db = client ?? this.prisma;
    const active = await db.subscription.findMany({ where: { userId, status: "ACTIVE", currentPeriodEnd: { gt: now } }, select: { plan: true, currentPeriodEnd: true } });
    const selected = active.filter(row => row.plan in PLAN_ORDER).sort((a, b) => PLAN_ORDER[b.plan as MembershipPlan] - PLAN_ORDER[a.plan as MembershipPlan] || b.currentPeriodEnd.getTime() - a.currentPeriodEnd.getTime())[0];
    const plan = (selected?.plan ?? "FREE") as MembershipPlan;
    const expireAt = selected?.currentPeriodEnd ?? null;
    await db.membership.upsert({ where: { userId }, update: { plan, status: "ACTIVE", expireAt }, create: { userId, plan, status: "ACTIVE", expireAt } });
    await db.user.update({ where: { id: userId }, data: { membershipTier: plan, membershipExpiresAt: expireAt } });
    return { plan, expireAt };
  }
}
