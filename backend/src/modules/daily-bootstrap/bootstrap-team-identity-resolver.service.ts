import { Injectable } from "@nestjs/common";
import { Prisma, SyncStatus, SyncType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { LeagueIdentityService } from "../team-identity/league-identity.service";
import { TeamIdentityService } from "../team-identity/team-identity.service";
import { apiTeamIdFromLogo, detectTeamNameLanguage, normalizeTeamName } from "../team-identity/team-name-normalizer";

const MATCH_MARGIN_MS = 30 * 60 * 1000;
const PROVIDER_NAME = "API_FOOTBALL";

export type ResolverDecision =
  | "VERIFIED_EXISTING"
  | "SAFE_ALIAS_CREATE"
  | "SAFE_TEAM_DATASOURCE_CREATE"
  | "MANUAL_REVIEW_REQUIRED"
  | "NO_LOCAL_CANDIDATE";

type Candidate = Prisma.MatchGetPayload<{
  include: {
    homeTeam: { include: { aliases: true; providerSources: true } };
    awayTeam: { include: { aliases: true; providerSources: true } };
    dataSources: true;
  };
}>;

type TeamWithIdentity = Candidate["homeTeam"];

@Injectable()
export class BootstrapTeamIdentityResolverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leagues: LeagueIdentityService,
    private readonly identities: TeamIdentityService,
  ) {}

  async dryRun(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, matchStatus: { in: ["UNMATCHED", "AMBIGUOUS"] } },
      orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }],
    });
    const normalizedNames = [...new Set(entries.flatMap((entry) => [normalizeTeamName(entry.homeTeamName), normalizeTeamName(entry.awayTeamName)]))];
    const [aliases, providerMappings, provider] = await Promise.all([
      this.prisma.teamAlias.findMany({ where: { normalizedAlias: { in: normalizedNames } }, include: { team: true } }),
      this.prisma.teamDataSource.findMany({ where: { providerName: PROVIDER_NAME }, include: { team: true } }),
      this.prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" }, select: { name: true } }),
    ]);
    const aliasMap = new Map<string, typeof aliases>();
    for (const alias of aliases) aliasMap.set(alias.normalizedAlias, [...(aliasMap.get(alias.normalizedAlias) ?? []), alias]);
    const byExternal = new Map(providerMappings.map((mapping) => [mapping.externalId, mapping]));
    const byTeam = new Map(providerMappings.map((mapping) => [mapping.teamId, mapping]));

    const rows: any[] = [];
    for (const entry of entries) {
      const matches = await this.prisma.match.findMany({
        where: {
          matchTimeUTC: {
            gte: new Date(entry.kickoffTime.getTime() - MATCH_MARGIN_MS),
            lte: new Date(entry.kickoffTime.getTime() + MATCH_MARGIN_MS),
          },
          ...(provider ? { dataSources: { some: { providerName: provider.name } } } : {}),
        },
        include: {
          homeTeam: { include: { aliases: true, providerSources: true } },
          awayTeam: { include: { aliases: true, providerSources: true } },
          dataSources: true,
        },
        orderBy: [{ matchTimeUTC: "asc" }, { id: "asc" }],
      });
      const candidates = await Promise.all(matches.map(async (match) => this.candidate(entry, match, provider?.name, aliasMap, byExternal, byTeam)));
      const roleConflicts = candidates.filter((candidate) => candidate.roleConflict);
      const leagueCandidates = candidates.filter((candidate) => candidate.leagueMatched && !candidate.roleConflict && !candidate.aliasConflict);
      const identityDisambiguated = candidates.filter((candidate) => !candidate.roleConflict && !candidate.aliasConflict && (candidate.home.aliasState.verifiedExact || candidate.away.aliasState.verifiedExact));
      const reasonableCandidates = [...new Map([...leagueCandidates, ...identityDisambiguated].map((candidate) => [candidate.candidateMatchId, candidate])).values()];
      const selected = reasonableCandidates.length === 1 ? reasonableCandidates[0] : null;
      const baseReason = matches.length === 0 ? "NO_LOCAL_FIXTURE"
        : roleConflicts.length > 0 && leagueCandidates.length === 0 ? "ROLE_CONFLICT"
        : candidates.every((candidate) => !candidate.leagueMatched) ? "LEAGUE_CONFLICT"
        : reasonableCandidates.length > 1 ? "MULTIPLE_TIME_CANDIDATES"
        : candidates.some((candidate) => candidate.aliasConflict) && !selected ? "OFFICIAL_ALIAS_MISSING"
        : "OTHER";
      rows.push({
        entryId: entry.id,
        businessDate: entry.businessDate,
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        officialLeague: entry.leagueName,
        officialHome: entry.homeTeamName,
        officialAway: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        matchReason: entry.matchReason,
        classification: selected ? "OFFICIAL_ALIAS_MISSING" : baseReason,
        selectedCandidateMatchId: selected?.candidateMatchId ?? null,
        candidates,
        home: selected ? this.teamResolution(entry.homeTeamName, "HOME", selected.home, selected, aliasMap) : this.unresolved(entry.homeTeamName, "HOME", baseReason),
        away: selected ? this.teamResolution(entry.awayTeamName, "AWAY", selected.away, selected, aliasMap) : this.unresolved(entry.awayTeamName, "AWAY", baseReason),
      });
    }

    this.invalidateCrossRowConflicts(rows);
    const teamRows = rows.flatMap((row) => [row.home, row.away]);
    const uniqueOfficialTeams = new Set(teamRows.map((row: any) => normalizeTeamName(row.officialName))).size;
    const safeAliasKeys = new Set(teamRows.filter((row: any) => row.decision === "SAFE_ALIAS_CREATE").map((row: any) => `${normalizeTeamName(row.officialName)}:${row.canonicalTeamId}`));
    const safeMappingKeys = new Set(teamRows.filter((row: any) => row.providerDecision === "SAFE_TEAM_DATASOURCE_CREATE").map((row: any) => `${row.canonicalTeamId}:${row.providerTeamId}`));
    const aliasGrowthLimit = Math.max(1, Math.ceil(uniqueOfficialTeams * 0.8));
    const mappingGrowthLimit = Math.max(1, Math.ceil(uniqueOfficialTeams * 0.8));
    const identityGrowthAnomaly = safeAliasKeys.size > aliasGrowthLimit || safeMappingKeys.size > mappingGrowthLimit;
    return {
      businessDate,
      externalApiRequests: 0,
      officialEntries: entries.length,
      uniqueOfficialTeams,
      existingAliases: teamRows.filter((row: any) => row.decision === "VERIFIED_EXISTING").length,
      safeAliasCreates: safeAliasKeys.size,
      safeProviderMappings: safeMappingKeys.size,
      aliasConflicts: teamRows.filter((row: any) => row.reason === "ALIAS_CONFLICT").length,
      manualReview: teamRows.filter((row: any) => row.decision === "MANUAL_REVIEW_REQUIRED").length,
      noCandidate: teamRows.filter((row: any) => row.decision === "NO_LOCAL_CANDIDATE").length,
      classifications: this.countBy(rows, "classification"),
      identityGrowthGuard: { status: identityGrowthAnomaly ? "IDENTITY_GROWTH_ANOMALY" : "PASS", aliasGrowthLimit, mappingGrowthLimit, proposedAliases: safeAliasKeys.size, proposedTeamDataSources: safeMappingKeys.size },
      rows,
    };
  }

  async applySafe(businessDate: string) {
    const dryRun = await this.dryRun(businessDate);
    if (dryRun.identityGrowthGuard.status !== "PASS") return { status: "IDENTITY_GROWTH_ANOMALY", externalApiRequests: 0, aliasesCreated: 0, providerMappingsCreated: 0, dryRun };
    const teamRows = dryRun.rows.flatMap((row: any) => [row.home, row.away]);
    const mappingRows = this.unique(teamRows.filter((row: any) => row.providerDecision === "SAFE_TEAM_DATASOURCE_CREATE"), (row) => `${row.canonicalTeamId}:${row.providerTeamId}`);
    const aliasRows = this.unique(teamRows.filter((row: any) => row.decision === "SAFE_ALIAS_CREATE"), (row) => `${normalizeTeamName(row.officialName)}:${row.canonicalTeamId}`);
    let providerMappingsCreated = 0;
    let aliasesCreated = 0;
    const conflicts: any[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const row of mappingRows) {
        const [external, team] = await Promise.all([
          tx.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: PROVIDER_NAME, externalId: row.providerTeamId } } }),
          tx.teamDataSource.findUnique({ where: { teamId_providerName: { teamId: row.canonicalTeamId, providerName: PROVIDER_NAME } } }),
        ]);
        if ((external && external.teamId !== row.canonicalTeamId) || (team && team.externalId !== row.providerTeamId)) { conflicts.push({ ...row, reason: "PROVIDER_ID_CONFLICT" }); continue; }
        if (external || team) continue;
        await tx.teamDataSource.create({ data: { teamId: row.canonicalTeamId, providerName: PROVIDER_NAME, externalId: row.providerTeamId, verified: true, evidenceType: "BOOTSTRAP_SAFE_RESOLVER", evidence: JSON.stringify(row.evidence), sourceLeagueId: row.leagueId } });
        providerMappingsCreated += 1;
      }
      for (const row of aliasRows) {
        const current = await tx.teamAlias.findMany({ where: { normalizedAlias: normalizeTeamName(row.officialName) } });
        if (current.some((alias) => alias.teamId !== row.canonicalTeamId) || current.some((alias) => !alias.verified)) { conflicts.push({ ...row, reason: "ALIAS_CONFLICT" }); continue; }
        if (current.some((alias) => alias.teamId === row.canonicalTeamId && alias.verified)) continue;
        const mapping = await tx.teamDataSource.findUnique({ where: { teamId_providerName: { teamId: row.canonicalTeamId, providerName: PROVIDER_NAME } } });
        if (!mapping?.verified || mapping.externalId !== row.providerTeamId) { conflicts.push({ ...row, reason: "TEAM_DATASOURCE_MISSING" }); continue; }
        await tx.teamAlias.create({ data: { teamId: row.canonicalTeamId, apiTeamId: row.providerTeamId, alias: row.officialName, normalizedAlias: normalizeTeamName(row.officialName), language: detectTeamNameLanguage(row.officialName), source: "BOOTSTRAP_SAFE_RESOLVER", verified: true, confidence: 95 } });
        aliasesCreated += 1;
      }
    });
    this.identities.clearCache();
    const result = { status: conflicts.length ? "PARTIAL" : "SUCCESS", businessDate, externalApiRequests: 0, aliasesCreated, providerMappingsCreated, conflicts, manualReview: dryRun.manualReview, noCandidate: dryRun.noCandidate, dryRun };
    await this.prisma.syncLog.create({ data: { provider: "DAILY_BOOTSTRAP", type: "BOOTSTRAP_TEAM_IDENTITY_RESOLVER", syncType: SyncType.MATCH, status: conflicts.length ? SyncStatus.FAILED : SyncStatus.SUCCESS, requestCount: 0, successCount: aliasesCreated + providerMappingsCreated, failedCount: conflicts.length + dryRun.manualReview + dryRun.noCandidate, recordCount: dryRun.officialEntries, message: JSON.stringify({ businessDate, aliasesCreated, providerMappingsCreated, conflicts, manualReview: dryRun.manualReview, noCandidate: dryRun.noCandidate, identityGrowthGuard: dryRun.identityGrowthGuard, externalApiRequests: 0 }) } });
    return result;
  }

  private async candidate(entry: any, match: Candidate, matchProviderName: string | undefined, aliasMap: Map<string, any[]>, byExternal: Map<string, any>, byTeam: Map<number, any>) {
    const league = await this.leagues.compare(entry.leagueName, match.league, match.leagueId);
    const homeAlias = this.aliasState(entry.homeTeamName, match.homeTeamId, aliasMap);
    const awayAlias = this.aliasState(entry.awayTeamName, match.awayTeamId, aliasMap);
    const reversedHome = this.aliasState(entry.homeTeamName, match.awayTeamId, aliasMap);
    const reversedAway = this.aliasState(entry.awayTeamName, match.homeTeamId, aliasMap);
    const home = this.teamEvidence(match.homeTeam, match.leagueId, byExternal, byTeam);
    const away = this.teamEvidence(match.awayTeam, match.leagueId, byExternal, byTeam);
    const source = match.dataSources.find((item) => !matchProviderName || item.providerName === matchProviderName) ?? match.dataSources[0];
    return {
      candidateMatchId: match.id,
      fixtureId: source?.externalId ?? null,
      candidateKickoff: match.matchTimeUTC.toISOString(),
      timeDiffMinutes: Number((Math.abs(match.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000).toFixed(2)),
      leagueId: match.leagueId,
      leagueName: match.league,
      leagueMatched: league.matched,
      leagueEvidence: league.evidence,
      identityDisambiguated: homeAlias.verifiedExact || awayAlias.verifiedExact,
      roleConflict: (reversedHome.verifiedExact && !homeAlias.verifiedExact) || (reversedAway.verifiedExact && !awayAlias.verifiedExact),
      aliasConflict: homeAlias.conflict || awayAlias.conflict,
      home: { ...home, aliasState: homeAlias },
      away: { ...away, aliasState: awayAlias },
    };
  }

  private teamEvidence(team: TeamWithIdentity, leagueId: number | null, byExternal: Map<string, any>, byTeam: Map<number, any>) {
    const stored = team.providerSources.find((source) => source.providerName === PROVIDER_NAME);
    const providerTeamId = stored?.externalId ?? apiTeamIdFromLogo(team.logoUrl ?? team.logo);
    const external = providerTeamId ? byExternal.get(providerTeamId) : null;
    const teamMapping = byTeam.get(team.id);
    const conflict = Boolean((external && external.teamId !== team.id) || (teamMapping && providerTeamId && teamMapping.externalId !== providerTeamId));
    const verified = Boolean(stored?.verified && providerTeamId && stored.externalId === providerTeamId && !conflict);
    const safeCreate = Boolean(!stored && providerTeamId && !external && !teamMapping && !conflict);
    return {
      canonicalTeamId: team.id,
      canonicalName: team.name,
      providerTeamId,
      providerDataSourceStatus: verified ? "VERIFIED" : safeCreate ? "SAFE_CREATE" : conflict ? "CONFLICT" : "MISSING",
      providerDecision: verified ? "VERIFIED_EXISTING" : safeCreate ? "SAFE_TEAM_DATASOURCE_CREATE" : "MANUAL_REVIEW_REQUIRED",
      leagueId,
    };
  }

  private teamResolution(officialName: string, role: "HOME" | "AWAY", team: any, candidate: any, aliasMap: Map<string, any[]>) {
    const alias = this.aliasState(officialName, team.canonicalTeamId, aliasMap);
    const providerSafe = ["VERIFIED_EXISTING", "SAFE_TEAM_DATASOURCE_CREATE"].includes(team.providerDecision);
    const decision: ResolverDecision = alias.verifiedExact ? "VERIFIED_EXISTING"
      : !alias.exists && providerSafe ? "SAFE_ALIAS_CREATE"
      : "MANUAL_REVIEW_REQUIRED";
    const reason = alias.conflict || (alias.exists && !alias.verifiedExact) ? "ALIAS_CONFLICT"
      : !team.providerTeamId ? "TEAM_DATASOURCE_MISSING"
      : team.providerDataSourceStatus === "CONFLICT" ? "TEAM_DATASOURCE_MISSING"
      : decision;
    return {
      officialName,
      role,
      decision,
      providerDecision: team.providerDecision,
      reason,
      canonicalTeamId: team.canonicalTeamId,
      canonicalName: team.canonicalName,
      providerTeamId: team.providerTeamId,
      teamDataSourceStatus: team.providerDataSourceStatus,
      fixtureId: candidate.fixtureId,
      candidateMatchId: candidate.candidateMatchId,
      timeDiffMinutes: candidate.timeDiffMinutes,
      leagueId: candidate.leagueId,
      leagueName: candidate.leagueName,
      evidence: { uniqueStrictCandidate: true, selectionBasis: candidate.leagueMatched ? "TIME_ROLE_LEAGUE" : "TIME_ROLE_VERIFIED_COUNTERPART", role, fixtureId: candidate.fixtureId, timeDiffMinutes: candidate.timeDiffMinutes, leagueMatched: candidate.leagueMatched, leagueEvidence: candidate.leagueEvidence, identityDisambiguated: candidate.identityDisambiguated, canonicalTeamId: team.canonicalTeamId, providerTeamId: team.providerTeamId, providerDataSourceStatus: team.providerDataSourceStatus },
    };
  }

  private unresolved(officialName: string, role: "HOME" | "AWAY", reason: string) { return { officialName, role, decision: reason === "NO_LOCAL_FIXTURE" ? "NO_LOCAL_CANDIDATE" : "MANUAL_REVIEW_REQUIRED", providerDecision: "MANUAL_REVIEW_REQUIRED", reason, canonicalTeamId: null, canonicalName: null, providerTeamId: null, teamDataSourceStatus: "UNKNOWN", fixtureId: null, candidateMatchId: null, timeDiffMinutes: null, leagueId: null, leagueName: null, evidence: null }; }
  private aliasState(name: string, teamId: number, aliasMap: Map<string, any[]>) { const rows = aliasMap.get(normalizeTeamName(name)) ?? []; const teams = new Set(rows.map((row) => row.teamId)); return { exists: rows.length > 0, verifiedExact: rows.some((row) => row.teamId === teamId && row.verified) && new Set(rows.filter((row) => row.verified).map((row) => row.teamId)).size === 1, conflict: teams.size > 1 || rows.some((row) => row.teamId !== teamId) || rows.some((row) => !row.verified), rows: rows.map((row) => ({ aliasId: row.id, teamId: row.teamId, teamName: row.team.name, verified: row.verified, source: row.source })) }; }
  private invalidateCrossRowConflicts(rows: any[]) { const proposals = new Map<string, Set<number>>(); for (const team of rows.flatMap((row) => [row.home, row.away])) if (team.decision === "SAFE_ALIAS_CREATE") { const key = normalizeTeamName(team.officialName); proposals.set(key, new Set([...(proposals.get(key) ?? []), team.canonicalTeamId])); } for (const team of rows.flatMap((row) => [row.home, row.away])) if (team.decision === "SAFE_ALIAS_CREATE" && (proposals.get(normalizeTeamName(team.officialName))?.size ?? 0) > 1) { team.decision = "MANUAL_REVIEW_REQUIRED"; team.reason = "ALIAS_CONFLICT"; } }
  private countBy(rows: Array<Record<string, any>>, key: string) { return Object.fromEntries([...new Set(rows.map((row) => row[key]))].map((value) => [value, rows.filter((row) => row[key] === value).length])); }
  private unique<T>(rows: T[], key: (row: T) => string) { return [...new Map(rows.map((row) => [key(row), row])).values()]; }
}
