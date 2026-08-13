import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { EntitlementService } from "../commercial/entitlement.service";
import { SubscriptionProductService } from "../commercial/subscription-product.service";
import { entitlementsFor, PLAN_ORDER, type MembershipPlan } from "../commercial/commercial.constants";
@Injectable()
export class MembershipFeatureGateService{
 constructor(private readonly prisma:PrismaService,private readonly central:EntitlementService,private readonly products:SubscriptionProductService){}
 catalog(){return this.products.catalog();}
 tier(userId:number){return this.central.plan(userId);}
 entitlements(tier:string){const plan=tier in PLAN_ORDER?tier as MembershipPlan:"FREE";return Object.fromEntries(entitlementsFor(plan).map(x=>[x,true]));}
 async overview(userId?:number){if(!userId)return{tier:"FREE",startedAt:null,expiresAt:null,daysRemaining:null,entitlements:this.entitlements("FREE"),personalChallenge:null};const tier=await this.tier(userId),membership=await this.prisma.membership.findUnique({where:{userId}}),expiresAt=tier==="FREE"?null:membership?.expireAt??null,personal=tier==="PRO_PLUS"?await this.prisma.aIChallenge.findFirst({where:{userId,challengeType:"USER",status:"ACTIVE"},orderBy:{createdAt:"desc"}}):null,initial=Number(personal?.initialBalance??0),current=Number(personal?.currentBalance??0);return{tier,startedAt:membership?.createdAt.toISOString()??null,expiresAt:expiresAt?.toISOString()??null,daysRemaining:expiresAt?Math.max(0,Math.ceil((expiresAt.getTime()-Date.now())/86400000)):null,entitlements:this.entitlements(tier),personalChallenge:personal?{id:personal.id.toString(),name:personal.name,initialBalance:initial,currentBalance:current,cumulativeProfitLoss:current-initial,roi:initial?(current-initial)/initial:0,day:1,durationDays:personal.durationDays,todayStatus:"等待今日计划"}:null};}
 async require(userId:number,tier:"PRO"|"PRO_PLUS"){const current=await this.tier(userId);if(PLAN_ORDER[current]<PLAN_ORDER[tier])throw new ForbiddenException({code:"MEMBERSHIP_REQUIRED",requiredTier:tier,currentTier:current,cta:tier==="PRO"?"升级 PRO":"升级 PRO+"});return current;}
}
