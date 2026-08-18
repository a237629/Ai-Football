import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchService } from "../match/match.service";
import { UserEventService } from "../user-growth/user-event.service";
@Injectable()
export class FavoriteService {
  constructor(private readonly prisma: PrismaService, private readonly matches: MatchService, private readonly events:UserEventService) {}
  async add(userId: number, aggregatedMatchId: number) { await this.ensure(aggregatedMatchId); await this.prisma.favoriteMatch.upsert({ where: { userId_aggregatedMatchId: { userId, aggregatedMatchId } }, update: {}, create: { userId, aggregatedMatchId } }); await this.events.record(userId,"ADD_FAVORITE",aggregatedMatchId); return { success: true, favorited: true, aggregatedMatchId }; }
  async remove(userId: number, aggregatedMatchId: number) { await this.prisma.favoriteMatch.deleteMany({ where: { userId, aggregatedMatchId } }); return { success: true, favorited: false, aggregatedMatchId }; }
  async list(userId: number) { const rows = await this.prisma.favoriteMatch.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }); return Promise.all(rows.map((row) => this.matches.findOne(row.aggregatedMatchId))); }
  private async ensure(matchId: number) { if (!await this.prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })) throw new NotFoundException("比赛不存在"); }
}
