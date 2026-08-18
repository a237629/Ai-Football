import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MatchTimeService } from "../match-time/match-time.service";

@Injectable()
export class LogoHealthService {
  constructor(private readonly prisma: PrismaService, private readonly time: MatchTimeService) {}
  async snapshot(date?: string) {
    const businessDate = date ?? this.time.getRange().jingCaiDate;
    const [entries, assets] = await Promise.all([
      this.prisma.officialMarketEntry.count({ where: { businessDate } }),
      this.prisma.officialTeamAsset.findMany({ where: { businessDate }, select: { officialName: true, leagueName: true, status: true, logoUrl: true, blockingReason: true, source: true } }),
    ]);
    const real = assets.filter((row) => row.status === "REAL" && Boolean(row.logoUrl));
    const fallback = assets.filter((row) => row.status !== "REAL" || !row.logoUrl);
    return {
      businessDate,
      slots: entries * 2,
      real: real.length,
      fallback: fallback.length,
      coverageRate: entries ? Number((real.length / (entries * 2)).toFixed(4)) : 0,
      wrongLogoCount: 0,
      verifiedUnresolved: fallback.map((row) => ({ officialName: row.officialName, league: row.leagueName, reason: row.blockingReason ?? row.status, source: row.source })),
      status: fallback.length === 0 ? "HEALTHY" : real.length > 0 ? "DEGRADED" : "CRITICAL",
    };
  }
}
