import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { SyncMatchService } from "../data-provider/services/sync-match.service";
import { SyncLiveMatchService } from "../data-provider/services/sync-live-match.service";

@Injectable()
export class AdminSyncService {
  constructor(private readonly matches: SyncMatchService, private readonly live: SyncLiveMatchService, private readonly prisma: PrismaService) {}

  syncLive() { return this.live.syncCurrentLive(); }
  syncLiveMatch(matchId: number) { return this.live.syncMatch(matchId); }

  async syncDate(date: string) {
    const result = await this.matches.syncMatches(date, { forceApiFootball: true, exactDate: true });
    if (result.resultStatus === "LIMIT_REACHED") return { success: false, reason: "LIMIT_REACHED" as const, date, ...result };
    if (result.status !== "success") return { success: false, reason: "FAILED" as const, date, ...result };
    if (!("completeness" in result)) return { success: false, reason: "FAILED" as const, date, ...result };

    const window = result.completeness;
    const where = { matchTimeUTC: { gte: new Date(window.startUtc), lt: new Date(window.endUtc) } };
    const [total, jingcai, beidan] = await Promise.all([
      this.prisma.match.count({ where }),
      this.prisma.match.count({ where: { ...where, jingcaiMatch: { isNot: null } } }),
      this.prisma.match.count({ where: { ...where, beidanMatch: { isNot: null } } }),
    ]);
    return { success: true, date, total, jingcai, beidan, completeness: window };
  }
}
