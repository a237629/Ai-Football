import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { LEAGUE_TRANSLATIONS } from "./football_translation";
@Injectable()
export class LeagueTranslationService {
  constructor(private readonly prisma: PrismaService) {}
  async translate(originalName: string, leagueId?: number) {
    if (leagueId) {
      const mapping = await this.prisma.leagueMapping.findUnique({ where: { leagueId }, select: { leagueNameZh: true } });
      if (mapping?.leagueNameZh) return mapping.leagueNameZh;
    }
    const stored = await this.prisma.leagueTranslation.findUnique({ where: { apiName: originalName }, select: { zhName: true } });
    if (stored?.zhName) return stored.zhName;
    const unified = await this.prisma.footballTranslation.findUnique({ where: { type_originalName: { type: "league", originalName } }, select: { zhName: true } });
    return unified?.zhName ?? LEAGUE_TRANSLATIONS[originalName] ?? originalName;
  }
}
