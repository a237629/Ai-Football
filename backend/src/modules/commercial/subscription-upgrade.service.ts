import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { MembershipPlan } from "./commercial.constants";
@Injectable()
export class SubscriptionUpgradeService { constructor(private readonly prisma: PrismaService) {} async project(userId:number,previousPlan:MembershipPlan,newPlan:MembershipPlan,expireAt:Date,orderId:bigint){await this.prisma.$transaction([this.prisma.membership.upsert({where:{userId},update:{plan:newPlan,status:"ACTIVE",expireAt},create:{userId,plan:newPlan,status:"ACTIVE",expireAt}}),this.prisma.user.update({where:{id:userId},data:{membershipTier:newPlan,membershipExpiresAt:expireAt}}),...(previousPlan!==newPlan?[this.prisma.subscriptionUpgrade.create({data:{userId,orderId,previousPlan,newPlan}})]:[])]);} }
