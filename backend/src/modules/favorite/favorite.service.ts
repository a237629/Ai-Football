import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchService } from "../match/match.service";
@Injectable()
export class FavoriteService {
  constructor(private readonly prisma: PrismaService, private readonly matches: MatchService) {}
  async add(userId: number, matchId: number) { await this.ensure(matchId); await this.prisma.favoriteMatch.upsert({ where: { userId_matchId: { userId, matchId } }, update: {}, create: { userId, matchId } }); return { success: true, favorited: true }; }
  async remove(userId: number, matchId: number) { await this.prisma.favoriteMatch.deleteMany({ where: { userId, matchId } }); return { success: true, favorited: false }; }
  async list(userId: number) { const rows = await this.prisma.favoriteMatch.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }); return Promise.all(rows.map((row) => this.matches.findOne(row.matchId))); }
  private async ensure(matchId: number) { if (!await this.prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })) throw new NotFoundException("比赛不存在"); }
}
