import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchService } from "../match/match.service";
import { UserEventService } from "../user-growth/user-event.service";

export type FollowPreferences = { notify?: boolean; kickoffReminder?: boolean; oddsChangeReminder?: boolean; analysisUpdateReminder?: boolean };

@Injectable()
export class FollowService {
  constructor(private readonly prisma: PrismaService, private readonly matches: MatchService,private readonly events:UserEventService) {}
  async add(userId: number, matchId: number, preferences: FollowPreferences = {}) {
    if (!await this.prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })) throw new NotFoundException("比赛不存在");
    const values = { notify: preferences.notify ?? true, kickoffReminder: preferences.kickoffReminder ?? true, oddsChangeReminder: preferences.oddsChangeReminder ?? true, analysisUpdateReminder: preferences.analysisUpdateReminder ?? true };
    await this.prisma.matchFollow.upsert({ where: { userId_matchId: { userId, matchId } }, update: values, create: { userId, matchId, ...values } });
    await this.events.record(userId,"FOLLOW_MATCH",matchId);
    return { success: true, followed: true, reminders: values, deliveryEnabled: false };
  }
  async remove(userId: number, matchId: number) { await this.prisma.matchFollow.deleteMany({ where: { userId, matchId } }); return { success: true, followed: false }; }
  async list(userId: number) { const rows = await this.prisma.matchFollow.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }); return Promise.all(rows.map((row) => this.matches.findOne(row.matchId))); }
}
