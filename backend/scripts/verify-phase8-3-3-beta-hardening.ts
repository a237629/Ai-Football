import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { CommercialAnalyticsService } from "../src/modules/commercial/commercial-analytics.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { ManualAlipayPaymentAdapter } from "../src/modules/commercial/manual-alipay-payment.service";
import { MembershipProjectionService } from "../src/modules/commercial/membership-projection.service";
import { OrderStateMachine } from "../src/modules/commercial/order-state-machine.service";
import { SubscriptionProductService } from "../src/modules/commercial/subscription-product.service";

loadEnv({path:resolve(__dirname,"../.env")});
const prisma=new PrismaClient(),db=prisma as any;
const config={get:(key:string)=>({PAYMENT_MODE:"ALIPAY_MANUAL",PAID_BETA_ENABLED:"false",MANUAL_PAYMENT_SERVICE_START:"09:00",MANUAL_PAYMENT_SERVICE_END:"23:30",TIMEZONE:"Asia/Shanghai"} as Record<string,string>)[key]} as any;
const analytics=new CommercialAnalyticsService(db),entitlements=new EntitlementService(db),projection=new MembershipProjectionService(db),states=new OrderStateMachine(db),manual=new ManualAlipayPaymentAdapter(db,config,entitlements,projection,states,analytics),products=new SubscriptionProductService(db,config);
const phones=["13883330001","13883330002","13883330003"];
function assert(value:unknown,message:string):asserts value{if(!value)throw new Error(`CANARY_FAILED: ${message}`)}
async function testUser(phone:string,cohort="INTERNAL_TEST",role="USER"){return prisma.user.upsert({where:{phone},update:{cohort,role,status:"ACTIVE",membershipTier:"FREE",membershipExpiresAt:null},create:{phone,passwordHash:"phase833",username:`phase833_${phone}`,cohort,role,status:"ACTIVE",phoneVerified:true}})}
async function cleanupUser(userId:number){
 await prisma.commercialAnalyticsEvent.deleteMany({where:{userId}});
 await prisma.paymentAdminAction.deleteMany({where:{OR:[{adminUserId:userId},{order:{userId}}]}});
 await prisma.manualRefundConfirmation.deleteMany({where:{userId}});await prisma.manualPaymentIssue.deleteMany({where:{userId}});await prisma.manualPaymentConfirmation.deleteMany({where:{userId}});
 await prisma.paymentEvent.deleteMany({where:{order:{userId}}});await prisma.subscriptionUpgrade.deleteMany({where:{userId}});await prisma.subscriptionAuditLog.deleteMany({where:{userId}});
 await prisma.subscriptionOrder.updateMany({where:{userId},data:{subscriptionId:null}});await prisma.subscription.deleteMany({where:{userId}});await prisma.subscriptionOrder.deleteMany({where:{userId}});await prisma.membership.deleteMany({where:{userId}});
 await prisma.user.update({where:{id:userId},data:{membershipTier:"FREE",membershipExpiresAt:null}});
}
async function main(){
 await products.onModuleInit();
 const [buyer,second,normal,admin]=await Promise.all([testUser(phones[0]),testUser(phones[1]),testUser(phones[2],"NORMAL"),testUser("13883330099","INTERNAL_TEST","ADMIN")]);
 for(const row of [buyer,second,normal])await cleanupUser(row.id);
 const productionBefore=await prisma.paymentQrCode.findMany({where:{provider:"ALIPAY_MANUAL",isTest:false},select:{id:true,status:true,imageUrl:true,priority:true,updatedAt:true},orderBy:{id:"asc"}});
 await prisma.paymentQrCode.deleteMany({where:{provider:"ALIPAY_MANUAL",isTest:true,imageUrl:{startsWith:"/phase833/"}}});
 const proQr=await manual.addQr(admin.id,"PRO_MONTHLY","/phase833/pro.png","ACTIVE",833,true);
 await manual.addQr(admin.id,"PRO_PLUS_MONTHLY","/phase833/plus.png","ACTIVE",833,true);

 let normalBlocked=false;try{await manual.createOrder(normal.id,"PRO_MONTHLY")}catch(error:any){normalBlocked=error?.status===403}assert(normalBlocked,"A beta-closed NORMAL user must be blocked");
 const health=await prisma.paymentQrCode.count({where:{provider:"ALIPAY_MANUAL",status:"ACTIVE",isTest:true,product:{code:"PRO_MONTHLY"}}});assert(health===1&&proQr.isTest,"B test payment health must have exactly one ACTIVE QR");

 const first=await manual.createOrder(buyer.id,"PRO_MONTHLY"),reused=await manual.createOrder(buyer.id,"PRO_MONTHLY");assert(first.orderNo===reused.orderNo&&"reused" in reused&&reused.reused,"C unexpired PENDING must be reused");
 await prisma.subscriptionOrder.update({where:{orderNo:first.orderNo},data:{expiresAt:new Date(Date.now()-1000)}});
 const replacement=await manual.createOrder(buyer.id,"PRO_MONTHLY");assert(replacement.orderNo!==first.orderNo&&(await prisma.subscriptionOrder.findUniqueOrThrow({where:{orderNo:first.orderNo}})).status==="EXPIRED","D expired PENDING must be replaced");
 await manual.submit(buyer.id,replacement.orderNo);const waitingReuse=await manual.createOrder(buyer.id,"PRO_MONTHLY");assert(waitingReuse.orderNo===replacement.orderNo&&waitingReuse.status==="WAITING_MANUAL_CONFIRMATION","E WAITING must be reused");
 assert((await entitlements.plan(buyer.id))==="FREE","F user declaration must not grant membership");

 await manual.issue(admin.id,replacement.orderNo,"AMOUNT_MISMATCH","phase833 canary");let mismatchBlocked=false;try{await manual.confirm(admin.id,replacement.orderNo)}catch(error:any){mismatchBlocked=error?.status===409}assert(mismatchBlocked,"G amount mismatch must block confirmation");
 await prisma.manualPaymentIssue.updateMany({where:{order:{orderNo:replacement.orderNo}},data:{status:"RESOLVED"}});
 const confirmed=await manual.confirm(admin.id,replacement.orderNo),confirmedAgain=await manual.confirm(admin.id,replacement.orderNo);assert(confirmed.status==="PAID"&&confirmedAgain.idempotent&&(await entitlements.plan(buyer.id))==="PRO","H confirmation must be atomic and idempotent");

 const cancellable=await manual.createOrder(second.id,"PRO_PLUS_MONTHLY");await manual.submit(second.id,cancellable.orderNo);await manual.cancel(admin.id,cancellable.orderNo,"PAYMENT_NOT_FOUND");assert((await prisma.subscriptionOrder.findUniqueOrThrow({where:{orderNo:cancellable.orderNo}})).status==="CANCELLED","I cancellation must preserve no-entitlement state");
 const events=await prisma.commercialAnalyticsEvent.findMany({where:{userId:buyer.id},select:{event:true}}),eventNames=new Set(events.map(row=>row.event));assert(["ORDER_CREATED","PAYMENT_EXPIRED","MANUAL_PAYMENT_SUBMITTED","PAYMENT_CONFIRMED"].every(event=>eventNames.has(event)),"J commercial lifecycle events must be present");

 const productionAfter=await prisma.paymentQrCode.findMany({where:{provider:"ALIPAY_MANUAL",isTest:false},select:{id:true,status:true,imageUrl:true,priority:true,updatedAt:true},orderBy:{id:"asc"}});assert(JSON.stringify(productionAfter)===JSON.stringify(productionBefore),"production QR snapshot changed");
 console.log(JSON.stringify({status:"PASS",canaries:{A:"BETA_GATE",B:"TEST_QR_SINGLE_ACTIVE",C:"PENDING_REUSE",D:"PENDING_EXPIRY",E:"WAITING_REUSE",F:"NO_EARLY_ENTITLEMENT",G:"AMOUNT_MISMATCH_BLOCK",H:"CONFIRM_IDEMPOTENCY",I:"SAFE_CANCEL",J:"ANALYTICS_AND_PROD_QR_PROTECTION"},productionQrProtected:true},null,2));

 for(const row of [buyer,second,normal])await cleanupUser(row.id);await prisma.paymentAdminAction.deleteMany({where:{adminUserId:admin.id}});await prisma.paymentQrCode.deleteMany({where:{provider:"ALIPAY_MANUAL",isTest:true,imageUrl:{startsWith:"/phase833/"}}});
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>prisma.$disconnect());
