import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export const EVENT_TYPES=["VIEW_MATCH","VIEW_AI_ANALYSIS","VIEW_AI_PICK","ADD_FAVORITE","FOLLOW_MATCH","VIEW_ODDS"] as const;
export type EventType=typeof EVENT_TYPES[number];
@Injectable() export class UserEventService{constructor(private readonly prisma:PrismaService){}
  record(userId:number,eventType:EventType,targetId?:string|number){return this.prisma.userEvent.create({data:{userId,eventType,targetId:targetId==null?null:String(targetId)}});}
  async statistics(userId:number){const rows=await this.prisma.userEvent.findMany({where:{userId}});const count=(type:EventType)=>rows.filter(row=>row.eventType===type).length;const byMatch=new Map<string,number>();for(const row of rows.filter(row=>row.targetId))byMatch.set(row.targetId!, (byMatch.get(row.targetId!)??0)+1);return{views:count("VIEW_MATCH"),favorites:count("ADD_FAVORITE"),aiViews:count("VIEW_AI_ANALYSIS")+count("VIEW_AI_PICK"),oddsViews:count("VIEW_ODDS"),topMatches:[...byMatch].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([matchId,events])=>({matchId:Number(matchId),events}))};}
}
