import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class OddsService {
  constructor(private readonly prisma: PrismaService) {}
  findByMatch(matchId: number) {
    return this.prisma.odds.findMany({ where: { matchId }, orderBy: { createdAt: "asc" } });
  }

  async findHistory(matchId: number) {
    const exists = await this.prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!exists) throw new NotFoundException("比赛不存在");
    const records = await this.prisma.oddsHistory.findMany({ where: { matchId }, orderBy: { createdAt: "asc" } });
    const decimal = (value: Prisma.Decimal | null) => value == null ? null : Number(value);
    const marketNames = { EUROPEAN_ODDS: "欧洲赔率", ASIAN_HANDICAP: "亚洲让球", OVER_UNDER: "大小球", RESULT: "胜平负" } as const;
    return records.map((item) => ({
      id: item.id,
      time: new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Shanghai" }).format(item.createdAt),
      market: marketNames[item.marketType],
      marketType: item.marketType,
      company: item.company,
      line: item.line == null ? null : `${decimal(item.line)! < 0 ? "主 " : ""}${decimal(item.line)}`,
      lineValue: decimal(item.line),
      homeOdds: decimal(item.homeOdds),
      drawOdds: decimal(item.drawOdds),
      awayOdds: decimal(item.awayOdds),
      createdAt: item.createdAt,
    }));
  }
}
