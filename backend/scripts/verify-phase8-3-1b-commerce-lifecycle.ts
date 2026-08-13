import { PrismaClient } from "@prisma/client";
import { SubscriptionProductService } from "../src/modules/commercial/subscription-product.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { MembershipProjectionService } from "../src/modules/commercial/membership-projection.service";
import { OrderStateMachine } from "../src/modules/commercial/order-state-machine.service";
import { SandboxSubscriptionService } from "../src/modules/commercial/sandbox-subscription.service";
import { SubscriptionLifecycleService } from "../src/modules/commercial/subscription-lifecycle.service";

const prisma=new PrismaClient(),db=prisma as any,config={get:(key:string)=>key==="PAYMENT_MODE"?"SANDBOX":undefined} as any;
const entitlements=new EntitlementService(db),projection=new MembershipProjectionService(db),states=new OrderStateMachine(db),commerce=new SandboxSubscriptionService(db,config,entitlements,projection,states),lifecycle=new SubscriptionLifecycleService(db,projection,entitlements,states),products=new SubscriptionProductService(db);
function assert(value:unknown,message:string){if(!value)throw new Error(message)}
async function makeUser(suffix:string){const phone=`13831${suffix.padStart(6,"0")}`;return prisma.user.upsert({where:{phone},update:{status:"ACTIVE"},create:{phone,passwordHash:"sandbox",username:`lifecycle_${suffix}_${Date.now()}`,phoneVerified:true}})}
async function reset(userId:number){await prisma.subscriptionAuditLog.deleteMany({where:{userId}});await prisma.paymentEvent.deleteMany({where:{order:{userId}}});await prisma.subscriptionUpgrade.deleteMany({where:{userId}});await prisma.subscriptionOrder.updateMany({where:{userId},data:{subscriptionId:null}});await prisma.subscription.deleteMany({where:{userId}});await prisma.subscriptionOrder.deleteMany({where:{userId}});await prisma.membership.deleteMany({where:{userId}});await prisma.user.update({where:{id:userId},data:{membershipTier:"FREE",membershipExpiresAt:null}})}
async function buy(userId:number,code:string,event?:string,amount=1){const order=await commerce.createOrder(userId,code,amount);const paid=await commerce.pay(userId,order.orderNo,event??`pay-${order.orderNo}`);return{order,paid}}
async function main(){
 await products.onModuleInit();const users=await Promise.all(["001","002","003","004","005","006","007","008"].map(makeUser));for(const user of users)await reset(user.id);
 // Canary A: activation + authoritative pricing + one event.
 const a=await buy(users[0].id,"PRO_MONTHLY","event-a");assert(a.order.amount===9900&&a.order.clientAmountIgnored,"A price tamper");assert((await entitlements.plan(users[0].id)==="PRO"),"A activation");
 // Canary B: renewal extends from the existing end, not now.
 const before=(await prisma.subscription.findFirstOrThrow({where:{userId:users[0].id,plan:"PRO",status:"ACTIVE"}})).currentPeriodEnd;await buy(users[0].id,"PRO_MONTHLY","event-b");const renewed=await prisma.subscription.findFirstOrThrow({where:{userId:users[0].id,plan:"PRO",status:"ACTIVE"}});assert(renewed.currentPeriodEnd>before&&renewed.currentPeriodEnd.getUTCDate()===before.getUTCDate(),"B renewal extension");assert(await prisma.subscription.count({where:{userId:users[0].id,plan:"PRO"}})===1,"B duplicate subscription");
 // Canary C: cancellation is deferred and reversible.
 await commerce.cancelSubscription(users[0].id);assert((await entitlements.plan(users[0].id))==="PRO","C cancellation removed access");assert((await prisma.subscription.findUniqueOrThrow({where:{id:renewed.id}})).cancelAtPeriodEnd,"C flag");await commerce.resumeSubscription(users[0].id);assert(!(await prisma.subscription.findUniqueOrThrow({where:{id:renewed.id}})).cancelAtPeriodEnd,"C resume");
 // Canary D: deterministic expiry and projection downgrade.
 await prisma.subscription.update({where:{id:renewed.id},data:{currentPeriodEnd:new Date("2025-01-01T00:00:00Z"),endsAt:new Date("2025-01-01T00:00:00Z")}});const expiry=await lifecycle.run(new Date("2025-01-02T00:00:00Z"));assert(expiry.expiredSubscriptions>=1&&(await entitlements.plan(users[0].id))==="FREE","D expiry");
 // Canary E: PRO -> PRO+ and refund falls back to valid PRO.
 const ePro=await buy(users[1].id,"PRO_YEARLY","event-e-pro");const ePlus=await buy(users[1].id,"PRO_PLUS_MONTHLY","event-e-plus");assert((await entitlements.plan(users[1].id))==="PRO_PLUS","E upgrade");const refund=await commerce.refund(users[1].id,ePlus.order.orderNo,"refund-e");assert(refund.membership.plan==="PRO"&&(await entitlements.plan(users[1].id))==="PRO","E fallback");assert((await commerce.refund(users[1].id,ePlus.order.orderNo,"refund-e")).idempotent,"E refund idempotency");assert(ePro.paid.order.status==="PAID","E base paid");
 // Canary F: concurrent duplicate callback produces one subscription and one payment event.
 const fOrder=await commerce.createOrder(users[2].id,"PRO_PLUS_YEARLY",1);const concurrent=await Promise.allSettled([commerce.pay(users[2].id,fOrder.orderNo,"event-f"),commerce.pay(users[2].id,fOrder.orderNo,"event-f")]);assert(concurrent.some(x=>x.status==="fulfilled"),"F no successful callback");assert(await prisma.subscription.count({where:{userId:users[2].id,plan:"PRO_PLUS"}})===1,"F duplicate subscription");const fDb=await prisma.subscriptionOrder.findUniqueOrThrow({where:{orderNo:fOrder.orderNo}});assert(fDb.status==="PAID"&&await prisma.paymentEvent.count({where:{provider:"SANDBOX",eventId:"event-f"}})===1,"F idempotency");
 // Canary G: owner isolation and body price/plan tamper.
 let isolated=false;try{await commerce.orderByNo(users[3].id,fOrder.orderNo)}catch{isolated=true}assert(isolated,"G ownership");const g=await commerce.createOrder(users[3].id,"PRO_PLUS_YEARLY",10);assert(g.amount===209900&&g.clientAmountIgnored,"G authoritative PRO+ yearly price");
 // Canary H: failed/cancelled/expired orders never activate.
 const hCancel=await commerce.createOrder(users[4].id,"PRO_MONTHLY");await commerce.cancelOrder(users[4].id,hCancel.orderNo);const hFail=await commerce.createOrder(users[5].id,"PRO_MONTHLY");await commerce.failOrder(users[5].id,hFail.orderNo);const hExpire=await commerce.createOrder(users[6].id,"PRO_MONTHLY");await prisma.subscriptionOrder.update({where:{orderNo:hExpire.orderNo},data:{expiresAt:new Date("2025-01-01T00:00:00Z")}});await lifecycle.run(new Date("2025-01-02T00:00:00Z"));for(const user of users.slice(4,7))assert((await entitlements.plan(user.id))==="FREE","H unauthorized activation");
 // Illegal transition and audit coverage.
 let invalid=false;try{await states.transition(fDb.id,"CANCELLED")}catch(error:any){invalid=error?.response?.code==="INVALID_ORDER_STATE_TRANSITION"}assert(invalid,"state machine illegal transition");const auditActions=await prisma.subscriptionAuditLog.groupBy({by:["action"],where:{userId:{in:users.map(x=>x.id)}}});
 console.log(JSON.stringify({status:"PASS",canaries:{A:"activation + server price",B:"renewal extension",C:"cancel/resume",D:"expiry downgrade",E:"upgrade refund fallback",F:"concurrent idempotency",G:"ownership + tamper isolation",H:"terminal orders no access"},concurrent:concurrent.map(x=>x.status),auditActions:auditActions.map(x=>x.action),flags:{PAYMENT_MODE:"SANDBOX",WECHAT_PAY_ENABLED:false,ALIPAY_ENABLED:false,STRIPE_ENABLED:false,AUTO_EXECUTION:false}},null,2));
}
main().finally(()=>prisma.$disconnect());
