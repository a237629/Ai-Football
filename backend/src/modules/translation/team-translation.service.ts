import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { TEAM_TRANSLATIONS } from "./football_translation";
@Injectable()
export class TeamTranslationService {
  constructor(private readonly prisma: PrismaService) {}
  async translate(originalName: string, teamId?: string, logoUrl?: string, country?: string) {
    const stored = await this.prisma.teamTranslation.findFirst({
      where: { OR: [{ apiName: originalName }, { nameEn: originalName }, ...(teamId ? [{ teamId }] : [])] },
      select: { zhName: true, nameZh: true },
    });
    const storedName = stored?.nameZh ?? stored?.zhName;
    if (storedName) return storedName;
    const dictionaryName = TEAM_TRANSLATIONS[originalName];
    if (dictionaryName) return dictionaryName;
    const unified = await this.prisma.footballTranslation.findUnique({ where: { type_originalName: { type: "team", originalName } }, select: { zhName: true } });
    if (unified?.zhName) return unified.zhName;
    const queueId = teamId ?? `name:${originalName}`;
    await this.prisma.translationQueue.upsert({
      where: { type_teamId: { type: "team", teamId: queueId } },
      update: { teamName: originalName, logoUrl, country },
      create: { type: "team", teamId: queueId, teamName: originalName, logoUrl, country },
    });
    return originalName.trim() || "未知球队";
  }
}
