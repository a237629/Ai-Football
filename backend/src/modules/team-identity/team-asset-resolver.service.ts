import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { SyncStatus, SyncType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { normalizeTeamName } from "./team-name-normalizer";
import { OfficialTeamIdentityResolver, type OfficialTeamBlock } from "./official-team-identity-resolver.service";

type TeamSlot = { officialEntryId: number; aggregatedMatchId: number | null; league: string; officialName: string; role: "HOME" | "AWAY" };

@Injectable()
export class TeamAssetResolver {
  private retryRunning = false;
  constructor(private readonly prisma: PrismaService, private readonly identities: OfficialTeamIdentityResolver) {}

  async resolveBusinessDate(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, orderBy: [{ kickoffTime: "asc" }, { id: "asc" }] });
    const slots: TeamSlot[] = entries.flatMap((entry) => [
      { officialEntryId: entry.id, aggregatedMatchId: entry.matchId, league: entry.leagueName, officialName: entry.homeTeamName, role: "HOME" as const },
      { officialEntryId: entry.id, aggregatedMatchId: entry.matchId, league: entry.leagueName, officialName: entry.awayTeamName, role: "AWAY" as const },
    ]);
    const unique = [...new Map(slots.map((slot) => [this.key(slot.officialName, slot.league), slot])).values()];
    for (const slot of unique) await this.resolveAndPersist(businessDate, slot);
    const assets = await this.prisma.officialTeamAsset.findMany({ where: { businessDate } });
    const assetMap = new Map(assets.map((asset) => [this.key(asset.officialName, asset.leagueName), asset]));
    const rows = slots.map((slot) => {
      const asset = assetMap.get(this.key(slot.officialName, slot.league));
      return {
        aggregatedMatchId: slot.aggregatedMatchId, officialEntryId: slot.officialEntryId, league: slot.league, role: slot.role,
        officialTeamName: slot.officialName, canonicalTeamId: asset?.canonicalTeamId ?? null, providerTeamId: asset?.providerTeamId ?? null,
        logoUrl: asset?.logoUrl ?? null, status: asset?.status ?? "PENDING", source: asset?.source ?? "UNRESOLVED",
        blockingReason: asset ? asset.blockingReason : "TEAM_IDENTITY_UNRESOLVED",
      };
    });
    const realLogoResolved = rows.filter((row) => row.status === "REAL" && row.logoUrl).length;
    const fallbackLogoUsed = rows.length - realLogoResolved;
    const pendingLogo = rows.filter((row) => row.status === "PENDING").length;
    const failedLogo = rows.filter((row) => row.status === "FAILED").length;
    const result = {
      businessDate, officialMatchCount: entries.length, teamSlots: rows.length,
      uniqueTeams: new Set(rows.map((row) => normalizeTeamName(row.officialTeamName))).size,
      realLogoResolved, fallbackLogoUsed, pendingLogo, failedLogo,
      realLogoCoverageRate: rows.length ? realLogoResolved / rows.length : 1,
      visualCoverageRate: 1, rows,
    };
    await this.prisma.syncLog.create({ data: { provider: "TEAM_ASSET_RESOLVER", type: "PHASE8_2_9_TEAM_ASSETS", syncType: SyncType.MATCH, status: result.realLogoCoverageRate >= .9 ? SyncStatus.SUCCESS : SyncStatus.FAILED, requestCount: 0, successCount: realLogoResolved, failedCount: fallbackLogoUsed, recordCount: rows.length, message: JSON.stringify(result) } });
    return result;
  }

  async assetsForBusinessDate(businessDate: string) {
    const assets = await this.prisma.officialTeamAsset.findMany({ where: { businessDate } });
    return new Map(assets.map((asset) => [this.key(asset.officialName, asset.leagueName), asset]));
  }

  async recordBrokenLogo(input: { logoUrl: string; teamName?: string; businessDate?: string }) {
    const updated = await this.prisma.officialTeamAsset.updateMany({ where: { logoUrl: input.logoUrl }, data: { status: "STALE", blockingReason: "BROKEN_LOGO_URL", lastCheckedAt: new Date(), retryCount: { increment: 1 } } });
    await this.prisma.syncLog.create({ data: { provider: "TEAM_ASSET_RESOLVER", type: "BROKEN_LOGO_URL", syncType: SyncType.MATCH, status: SyncStatus.FAILED, failedCount: updated.count, message: JSON.stringify(input) } });
    return { recorded: true, affectedAssets: updated.count };
  }

  @Cron("0 37 */6 * * *", { timeZone: "Asia/Shanghai" })
  async retryPendingAssets() {
    if (this.retryRunning) return { status: "SKIPPED_LOCKED" };
    this.retryRunning = true;
    try {
      const latest = await this.prisma.officialMarketEntry.findFirst({ orderBy: { businessDate: "desc" }, select: { businessDate: true } });
      return latest ? await this.resolveBusinessDate(latest.businessDate) : { status: "NO_OFFICIAL_MARKETS" };
    } finally { this.retryRunning = false; }
  }

  private async resolveAndPersist(businessDate: string, slot: TeamSlot) {
    const current = await this.prisma.officialTeamAsset.findUnique({ where: { businessDate_normalizedOfficialName_normalizedLeagueName: { businessDate, normalizedOfficialName: normalizeTeamName(slot.officialName), normalizedLeagueName: normalizeTeamName(slot.league) } } });
    const resolution = await this.identities.resolve(slot.officialName, slot.league);
    const logoHealth = resolution.status === "REAL" && resolution.logoUrl ? await this.logoHealth(resolution.logoUrl) : "UNVERIFIED";
    const resolved = logoHealth === "INVALID"
      ? { ...resolution, status: "STALE", blockingReason: "BROKEN_LOGO_URL" }
      : logoHealth === "UNVERIFIED" && resolution.status === "REAL"
        ? { ...resolution, status: "PENDING_RETRY", blockingReason: "LOGO_VALIDATION_PENDING" }
        : resolution;
    return this.prisma.officialTeamAsset.upsert({
      where: { businessDate_normalizedOfficialName_normalizedLeagueName: { businessDate, normalizedOfficialName: normalizeTeamName(slot.officialName), normalizedLeagueName: normalizeTeamName(slot.league) } },
      create: { businessDate, officialName: slot.officialName, normalizedOfficialName: normalizeTeamName(slot.officialName), leagueName: slot.league, normalizedLeagueName: normalizeTeamName(slot.league), ...resolved, blockingReason: resolved.blockingReason as OfficialTeamBlock | null, verifiedAt: resolved.status === "REAL" ? new Date() : null },
      update: { canonicalTeamId: resolved.canonicalTeamId, providerTeamId: resolved.providerTeamId, logoUrl: resolved.logoUrl, source: resolved.source, status: resolved.status, blockingReason: resolved.blockingReason as OfficialTeamBlock | null, verifiedAt: resolved.status === "REAL" ? new Date() : current?.verifiedAt, lastCheckedAt: new Date(), retryCount: { increment: 1 } },
    });
  }
  private async logoHealth(url: string): Promise<"VALID" | "INVALID" | "UNVERIFIED"> {
    if (!/^https?:\/\//i.test(url)) return "INVALID";
    try {
      const response = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000), headers: { accept: "image/*" } });
      const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
      if (!response.ok || contentType.includes("text/html")) return "INVALID";
      const bytes = await response.arrayBuffer();
      return contentType.startsWith("image/") && bytes.byteLength > 0 ? "VALID" : "INVALID";
    } catch {
      // A temporary network failure must not erase a previously verified identity.
      return "UNVERIFIED";
    }
  }
  private key(name: string, league: string) { return `${normalizeTeamName(name)}::${normalizeTeamName(league)}`; }
}
