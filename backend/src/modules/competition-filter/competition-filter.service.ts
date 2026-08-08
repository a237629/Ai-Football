import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

/** LeagueMapping 仅用于联赛中文显示，不参与竞彩或北单归属判断。 */
@Injectable()
export class CompetitionFilterService {
  constructor(private readonly prisma: PrismaService) {}
  async getLeagueDisplayName(leagueId?: number, fallback?: string) {
    if (!leagueId) return fallback ?? "未知赛事";
    const mapping = await this.prisma.leagueMapping.findUnique({ where: { leagueId }, select: { leagueNameZh: true } });
    return mapping?.leagueNameZh || fallback || "未知赛事";
  }
}
