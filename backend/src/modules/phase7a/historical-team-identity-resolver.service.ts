import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type HistoricalIdentityResolution = {
  canonicalTeamId: number;
  providerTeamId: string | null;
  historicalTeamId: number | null;
  status: "RESOLVED" | "UNRESOLVED" | "CONFLICT";
  evidence: string;
};

@Injectable()
export class HistoricalTeamIdentityResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(canonicalTeamId: number): Promise<HistoricalIdentityResolution> {
    const sources = await this.prisma.teamDataSource.findMany({ where: { teamId: canonicalTeamId, providerName: "API_FOOTBALL", verified: true } });
    const providerIds = [...new Set(sources.map((row) => row.externalId))];
    if (providerIds.length > 1) return { canonicalTeamId, providerTeamId: null, historicalTeamId: null, status: "CONFLICT", evidence: "MULTIPLE_VERIFIED_PROVIDER_IDS" };
    if (providerIds.length === 0) return { canonicalTeamId, providerTeamId: null, historicalTeamId: null, status: "UNRESOLVED", evidence: "NO_VERIFIED_PROVIDER_ID" };
    const fixtureCount = await this.prisma.historicalFixtureRaw.count({ where: { OR: [{ homeTeamId: canonicalTeamId }, { awayTeamId: canonicalTeamId }] } });
    if (!fixtureCount) return { canonicalTeamId, providerTeamId: providerIds[0], historicalTeamId: null, status: "UNRESOLVED", evidence: "NO_HISTORICAL_FIXTURES_FOR_VERIFIED_PROVIDER" };
    return { canonicalTeamId, providerTeamId: providerIds[0], historicalTeamId: canonicalTeamId, status: "RESOLVED", evidence: `TEAM_DATA_SOURCE_EXACT+RAW_FIXTURE:${fixtureCount}` };
  }

  async resolveMany(canonicalTeamIds: number[]) {
    return Promise.all([...new Set(canonicalTeamIds)].map((teamId) => this.resolve(teamId)));
  }
}
