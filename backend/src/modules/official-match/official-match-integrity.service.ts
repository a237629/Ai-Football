import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type OfficialMatchIntegrityProblemType =
  | "STALE_MATCH_REFERENCE"
  | "MISSING_DATA_SOURCE"
  | "DATASOURCE_REBOUND"
  | "FIXTURE_CONFLICT";

@Injectable()
export class OfficialMatchIntegrityService {
  constructor(private readonly prisma: PrismaService) {}

  async audit(businessDate?: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { ...(businessDate ? { businessDate } : {}) },
      select: { id: true, officialCode: true, matchStatus: true, matchId: true, matchedFixtureId: true },
      orderBy: [{ businessDate: "asc" }, { marketType: "asc" }, { officialCode: "asc" }],
    });
    const matched = entries.filter((entry) => entry.matchStatus === "MATCHED");
    const matchIds = [...new Set(matched.flatMap((entry) => entry.matchId == null ? [] : [entry.matchId]))];
    const existingMatches = new Set((await this.prisma.match.findMany({ where: { id: { in: matchIds } }, select: { id: true } })).map((match) => match.id));
    const fixtureIds = [...new Set(matched.flatMap((entry) => entry.matchedFixtureId ? [entry.matchedFixtureId] : []))];
    const apiProviders = (await this.prisma.dataProviderConfig.findMany({ where: { providerType: "API_FOOTBALL" }, select: { name: true } })).map((provider) => provider.name);
    const sources = await this.prisma.dataSource.findMany({
      where: { externalId: { in: fixtureIds }, ...(apiProviders.length ? { providerName: { in: apiProviders } } : {}) },
      select: { id: true, providerName: true, externalId: true, matchId: true },
    });
    const byFixture = new Map<string, typeof sources>();
    for (const source of sources) byFixture.set(source.externalId, [...(byFixture.get(source.externalId) ?? []), source]);
    const problems: Array<{ officialEntryId: number; officialCode: string; matchId: number | null; fixtureId: string | null; problemType: OfficialMatchIntegrityProblemType }> = [];
    let validMatchReferences = 0;
    let missingDataSources = 0;
    let fixtureConflicts = 0;

    for (const entry of matched) {
      if (entry.matchId == null || !existingMatches.has(entry.matchId)) {
        problems.push({ officialEntryId: entry.id, officialCode: entry.officialCode, matchId: entry.matchId, fixtureId: entry.matchedFixtureId, problemType: "STALE_MATCH_REFERENCE" });
        continue;
      }
      validMatchReferences++;
      const fixtureSources = entry.matchedFixtureId ? byFixture.get(entry.matchedFixtureId) ?? [] : [];
      if (fixtureSources.length === 0) {
        missingDataSources++;
        problems.push({ officialEntryId: entry.id, officialCode: entry.officialCode, matchId: entry.matchId, fixtureId: entry.matchedFixtureId, problemType: "MISSING_DATA_SOURCE" });
        continue;
      }
      const targetIds = new Set(fixtureSources.map((source) => source.matchId));
      if (targetIds.size > 1) {
        fixtureConflicts++;
        problems.push({ officialEntryId: entry.id, officialCode: entry.officialCode, matchId: entry.matchId, fixtureId: entry.matchedFixtureId, problemType: "FIXTURE_CONFLICT" });
      } else if (!targetIds.has(entry.matchId)) {
        fixtureConflicts++;
        problems.push({ officialEntryId: entry.id, officialCode: entry.officialCode, matchId: entry.matchId, fixtureId: entry.matchedFixtureId, problemType: "DATASOURCE_REBOUND" });
      }
    }

    return {
      businessDate: businessDate ?? null,
      officialEntries: entries.length,
      matchedEntries: matched.length,
      validMatchReferences,
      staleMatchReferences: matched.length - validMatchReferences,
      missingDataSources,
      fixtureConflicts,
      problems,
    };
  }

  async auditAndWarn(context: string, businessDate?: string) {
    const result = await this.audit(businessDate);
    if (result.problems.length === 0) return result;
    await this.prisma.syncLog.create({
      data: {
        provider: "INTERNAL", type: "OFFICIAL_MATCH_INTEGRITY_WARNING", syncType: "MATCH", status: "SUCCESS",
        requestCount: 0, successCount: result.validMatchReferences, failedCount: result.problems.length,
        message: JSON.stringify({ severity: "WARNING", context, ...result }), recordCount: result.matchedEntries,
      },
    });
    return result;
  }
}
