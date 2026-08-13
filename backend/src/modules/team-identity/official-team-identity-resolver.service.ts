import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { OFFICIAL_PROVIDER_TEAM_ALIASES } from "./official-team-aliases";
import { apiTeamIdFromLogo, normalizeTeamName } from "./team-name-normalizer";

export type OfficialTeamBlock = "TEAM_IDENTITY_UNRESOLVED" | "NO_PROVIDER_TEAM_ID" | "NO_REAL_LOGO_ASSET" | "BROKEN_LOGO_URL" | "MULTIPLE_IDENTITY_CANDIDATES";
export type OfficialTeamResolution = { canonicalTeamId: number | null; providerTeamId: string | null; logoUrl: string | null; source: string; status: "REAL" | "PENDING" | "FAILED"; blockingReason: OfficialTeamBlock | null };

@Injectable()
export class OfficialTeamIdentityResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(officialName: string, leagueName: string): Promise<OfficialTeamResolution> {
    const normalized = normalizeTeamName(officialName);
    const leagueIdentity = await this.prisma.officialLeagueIdentity.findFirst({
      where: { normalizedOfficialLeague: normalizeTeamName(leagueName), verified: true },
      select: { providerLeagueId: true },
    });
    const maintainedNames = OFFICIAL_PROVIDER_TEAM_ALIASES[officialName] ?? [];
    if (maintainedNames.length) {
      const maintained = this.uniqueTeams(await this.prisma.team.findMany({ where: { name: { in: maintainedNames } }, include: { providerSources: true } }));
      const identities = new Set(maintained.map((team) => this.providerId(team) ?? `team:${team.id}`));
      if (maintained.length && identities.size === 1) return this.fromTeam(maintained[0], "MAINTAINED_OFFICIAL_ALIAS");
      if (identities.size > 1) return this.block("MULTIPLE_IDENTITY_CANDIDATES");
    }
    const aliases = await this.prisma.teamAlias.findMany({
      where: { normalizedAlias: normalized, verified: true },
      include: { team: { include: { providerSources: true } } },
      orderBy: { confidence: "desc" },
    });
    const scopedAliases = leagueIdentity ? aliases.filter((row) => row.leagueId == null || row.leagueId === leagueIdentity.providerLeagueId) : aliases;
    const aliasTeams = this.uniqueTeams(scopedAliases.map((row) => row.team));
    if (aliasTeams.length === 1) return this.fromTeam(aliasTeams[0], "VERIFIED_TEAM_ALIAS");
    if (aliasTeams.length > 1) return this.block("MULTIPLE_IDENTITY_CANDIDATES");

    const translation = await this.prisma.teamTranslation.findMany({
      where: { OR: [{ apiName: officialName }, { zhName: officialName }, { nameEn: officialName }, { nameZh: officialName }] },
    });
    const translatedNames = [...new Set(translation.flatMap((row) => [row.apiName, row.nameEn].filter((value): value is string => Boolean(value))))];
    const evidenceNames = translatedNames;
    const teams = evidenceNames.length ? await this.prisma.team.findMany({
      where: { name: { in: evidenceNames } }, include: { providerSources: true },
    }) : [];
    const scoped = leagueIdentity ? teams.filter((team) => !team.providerSources.length || team.providerSources.some((row) => row.sourceLeagueId == null || row.sourceLeagueId === leagueIdentity.providerLeagueId)) : teams;
    const candidates = this.uniqueTeams(scoped);
    if (candidates.length === 1) return this.fromTeam(candidates[0], "TEAM_TRANSLATION");
    if (candidates.length > 1) {
      const identities = new Set(candidates.map((team) => this.providerId(team) ?? `team:${team.id}`));
      if (identities.size !== 1) return this.block("MULTIPLE_IDENTITY_CANDIDATES");
      return this.fromTeam(candidates[0], "CONSISTENT_TRANSLATION_ALIAS");
    }

    const exact = await this.prisma.team.findMany({ where: { name: officialName }, include: { providerSources: true } });
    if (exact.length === 1) return this.fromTeam(exact[0], "CANONICAL_EXACT_NAME");
    if (translation.length === 1 && translation[0].logoUrl) return { canonicalTeamId: null, providerTeamId: translation[0].teamId ?? apiTeamIdFromLogo(translation[0].logoUrl), logoUrl: translation[0].logoUrl, source: "TRANSLATION_ASSET_CACHE", status: "REAL", blockingReason: null };
    return this.block("TEAM_IDENTITY_UNRESOLVED");
  }

  private fromTeam(team: { id: number; logo: string | null; logoUrl: string | null; providerSources: Array<{ externalId: string; verified: boolean }> }, source: string): OfficialTeamResolution {
    const providerTeamId = this.providerId(team);
    const logoUrl = team.logoUrl ?? team.logo ?? (providerTeamId ? `https://media.api-sports.io/football/teams/${providerTeamId}.png` : null);
    if (!logoUrl) return { canonicalTeamId: team.id, providerTeamId, logoUrl: null, source, status: "PENDING", blockingReason: providerTeamId ? "NO_REAL_LOGO_ASSET" : "NO_PROVIDER_TEAM_ID" };
    return { canonicalTeamId: team.id, providerTeamId: providerTeamId ?? apiTeamIdFromLogo(logoUrl), logoUrl, source, status: "REAL", blockingReason: null };
  }

  private providerId(team: { logo?: string | null; logoUrl?: string | null; providerSources: Array<{ externalId: string; verified: boolean }> }) {
    return team.providerSources.find((row) => row.verified)?.externalId ?? apiTeamIdFromLogo(team.logoUrl ?? team.logo) ?? null;
  }
  private uniqueTeams<T extends { id: number }>(teams: T[]) { return [...new Map(teams.map((team) => [team.id, team])).values()]; }
  private block(reason: OfficialTeamBlock): OfficialTeamResolution { return { canonicalTeamId: null, providerTeamId: null, logoUrl: null, source: "UNRESOLVED", status: "PENDING", blockingReason: reason }; }
}
