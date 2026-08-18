import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export const COMMERCIAL_EVENTS=["MEMBERSHIP_PAGE_VIEW","UPGRADE_CLICK","ORDER_CREATED","PAYMENT_PAGE_VIEW","MANUAL_PAYMENT_SUBMITTED","PAYMENT_CONFIRMED","PAYMENT_CANCELLED","PAYMENT_EXPIRED","REFUND_CONFIRMED","RENEWAL_CONFIRMED"] as const;
type CommercialEvent=typeof COMMERCIAL_EVENTS[number];

@Injectable()
export class CommercialAnalyticsService{
 constructor(private readonly prisma:PrismaService){}
 async client(userId:number,event:string,productCode?:string,orderNo?:string){
  if(!["MEMBERSHIP_PAGE_VIEW","UPGRADE_CLICK","PAYMENT_PAGE_VIEW"].includes(event))throw new BadRequestException("INVALID_CLIENT_COMMERCIAL_EVENT");
  let order:{id:bigint;userId:number;product:{code:string}}|null=null;
  if(orderNo){order=await this.prisma.subscriptionOrder.findUnique({where:{orderNo},include:{product:{select:{code:true}}}});if(!order||order.userId!==userId)throw new BadRequestException("ORDER_NOT_FOUND");}
  const day=new Date().toISOString().slice(0,10),key=order?`${event}:order:${order.id}`:`${event}:user:${userId}:${productCode??"ALL"}:${day}`;
  await this.record(event as CommercialEvent,{userId,productCode:order?.product.code??productCode,orderId:order?.id,dedupeKey:key});return{recorded:true};
 }
 async order(event:CommercialEvent,order:{id:bigint;userId:number;productId:number;commercialAction?:string},productCode:string,metadata?:Record<string,unknown>,client:any=this.prisma){return this.record(event,{userId:order.userId,productCode,orderId:order.id,dedupeKey:`${event}:order:${order.id}`,metadata},client)}
 async record(event:CommercialEvent,input:{userId?:number;productCode?:string;orderId?:bigint;dedupeKey:string;metadata?:Record<string,unknown>},client:any=this.prisma){
  try{return await client.commercialAnalyticsEvent.upsert({where:{dedupeKey:input.dedupeKey},update:{},create:{event,userId:input.userId,productCode:input.productCode,orderId:input.orderId,dedupeKey:input.dedupeKey,metadata:input.metadata}})}
  catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002")return client.commercialAnalyticsEvent.findUniqueOrThrow({where:{dedupeKey:input.dedupeKey}});throw error}
 }
 async funnel(plan="ALL",includeTest=false){
  const productCode=plan==="PRO"?{startsWith:"PRO_",not:{startsWith:"PRO_PLUS"}}:plan==="PRO_PLUS"?{startsWith:"PRO_PLUS"}:undefined;
  const rows=await this.prisma.commercialAnalyticsEvent.findMany({where:{...(productCode?{productCode}:{}),...(!includeTest?{OR:[{userId:null},{user:{cohort:{not:"INTERNAL_TEST"}}}]}:{})},select:{event:true,userId:true}});
  const count=(event:string)=>new Set(rows.filter(row=>row.event===event&&row.userId!=null).map(row=>row.userId)).size;
  const membershipPageUsers=count("MEMBERSHIP_PAGE_VIEW"),upgradeClickUsers=count("UPGRADE_CLICK"),orderCreatedUsers=count("ORDER_CREATED"),paymentPageUsers=count("PAYMENT_PAGE_VIEW"),manualSubmittedUsers=count("MANUAL_PAYMENT_SUBMITTED"),confirmedUsers=count("PAYMENT_CONFIRMED");
  const rate=(a:number,b:number)=>b?Number((a/b*100).toFixed(1)):null;
  return{membershipPageUsers,upgradeClickUsers,orderCreatedUsers,paymentPageUsers,manualSubmittedUsers,confirmedUsers,upgradeCTR:rate(upgradeClickUsers,membershipPageUsers),orderCreationRate:rate(orderCreatedUsers,upgradeClickUsers),paymentConfirmationRate:rate(confirmedUsers,orderCreatedUsers)};
 }
}
