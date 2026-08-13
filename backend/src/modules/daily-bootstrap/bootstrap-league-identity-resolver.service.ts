import { Injectable } from "@nestjs/common";
import { Prisma, SyncStatus, SyncType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { LeagueIdentityService } from "../team-identity/league-identity.service";
import { TeamIdentityService } from "../team-identity/team-identity.service";
import { normalizeTeamName } from "../team-identity/team-name-normalizer";

const MATCH_MARGIN_MS = 30 * 60 * 1000;
const PROVIDER_TYPE = "API_FOOTBALL";

type Candidate = Prisma.MatchGetPayload<{
  include: { homeTeam: true; awayTeam: true; dataSources: true };
}>;

type MappingDecision =
  | "VERIFIED_EXISTING"
  | "SAFE_OFFICIAL_LEAGUE_MAPPING"
  | "MANUAL_REVIEW_REQUIRED"
  | "NO_LOCAL_CANDIDATE"
  | "LEAGUE_MAPPING_CONFLICT"
  | "COMPETITION_STAGE_CONFLICT";

@Injectable()
export class BootstrapLeagueIdentityResolverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teams: TeamIdentityService,
    private readonly leagues: LeagueIdentityService,
  ) {}

  async dryRun(businessDate: string) {
    const [entries, evidenceEntries, provider, mappings, translations, officialIdentities] = await Promise.all([
      this.prisma.officialMarketEntry.findMany({
        where: { businessDate, matchStatus: { in: ["UNMATCHED", "AMBIGUOUS"] } },
        orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }],
      }),
      this.prisma.officialMarketEntry.findMany({
        where: { businessDate, matchId: { not: null }, matchStatus: "MATCHED" },
        include: { match: { include: { homeTeam: true, awayTeam: true, dataSources: true } } },
        orderBy: [{ kickoffTime: "asc" }, { id: "asc" }],
      }),
      this.prisma.dataProviderConfig.findFirst({
        where: { providerType: PROVIDER_TYPE },
        orderBy: { priority: "desc" },
        select: { name: true },
      }),
      this.prisma.leagueMapping.findMany({ orderBy: { leagueId: "asc" } }),
      this.prisma.leagueTranslation.findMany({ orderBy: { id: "asc" } }),
      this.prisma.officialLeagueIdentity.findMany({ orderBy: { id: "asc" } }),
    ]);
    const providerName = provider?.name ?? "API_FOOTBALL";

    const verifiedEvidence = (await Promise.all(evidenceEntries.map(async (entry) => {
      if (!entry.match) return null;
      const localMatches = await this.prisma.match.findMany({
        where: {
          matchTimeUTC: {
            gte: new Date(entry.kickoffTime.getTime() - MATCH_MARGIN_MS),
            lte: new Date(entry.kickoffTime.getTime() + MATCH_MARGIN_MS),
          },
          ...(provider ? { dataSources: { some: { providerName: provider.name } } } : {}),
        },
        include: { homeTeam: true, awayTeam: true, dataSources: true },
        orderBy: [{ matchTimeUTC: "asc" }, { id: "asc" }],
      });
      const evaluated = await Promise.all(localMatches.map((match) => this.evaluateCandidate(entry, match, provider?.name)));
      const directVerified = evaluated.filter((candidate) => candidate.teamIdentity.home.verified && candidate.teamIdentity.away.verified && !candidate.homeAwayReversed);
      const candidate = directVerified.length === 1 && directVerified[0].matchId === entry.matchId ? directVerified[0] : null;
      return candidate?.apiLeagueId != null
        ? { evidenceEntryId: entry.id, officialCode: entry.officialCode, officialLeague: entry.leagueName, candidate, uniqueVerifiedLineupCount: directVerified.length }
        : null;
    }))).filter((item): item is NonNullable<typeof item> => item != null);
    const evidenceByLeague = new Map<string, typeof verifiedEvidence>();
    for (const item of verifiedEvidence) {
      const key = normalizeTeamName(item.officialLeague);
      evidenceByLeague.set(key, [...(evidenceByLeague.get(key) ?? []), item]);
    }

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
        include: { homeTeam: true, awayTeam: true, dataSources: true },
        orderBy: [{ matchTimeUTC: "asc" }, { id: "asc" }],
      });
      const candidates = await Promise.all(matches.map((match) => this.evaluateCandidate(entry, match, provider?.name)));
      const direct = candidates.filter((candidate) => candidate.teamIdentity.home.verified && candidate.teamIdentity.away.verified && !candidate.homeAwayReversed);
      const reversed = candidates.filter((candidate) => candidate.homeAwayReversed);
      const providerLeagueIds = [...new Set(direct.map((candidate) => candidate.apiLeagueId).filter((id): id is number => id != null))];
      const sameLeagueEvidence = evidenceByLeague.get(normalizeTeamName(entry.leagueName)) ?? [];
      const evidenceLeagueIds = [...new Set(sameLeagueEvidence.map((item) => item.candidate.apiLeagueId).filter((id): id is number => id != null))];
      const combinedLeagueIds = [...new Set([...providerLeagueIds, ...evidenceLeagueIds])];
      const directSelected = direct.length === 1 && providerLeagueIds.length === 1 ? direct[0] : null;
      const evidenceSelected = evidenceLeagueIds.length === 1 ? sameLeagueEvidence.find((item) => item.candidate.apiLeagueId === evidenceLeagueIds[0])?.candidate ?? null : null;
      const selected = directSelected ?? evidenceSelected;
      const existing = this.existingMapping(entry.leagueName, selected?.apiLeagueId ?? null, providerName, mappings, translations, officialIdentities);
      const stage = selected ? this.competitionStage(entry.leagueName, selected.apiLeagueName) : { status: "NOT_EVALUATED", officialStage: null, providerStage: null };
      let decision: MappingDecision = "MANUAL_REVIEW_REQUIRED";
      let reason = "TEAM_IDENTITY_NOT_VERIFIED";

      if (combinedLeagueIds.length > 1) {
        decision = "LEAGUE_MAPPING_CONFLICT";
        reason = "OFFICIAL_LEAGUE_POINTS_TO_MULTIPLE_PROVIDER_LEAGUES";
      } else if (matches.length === 0) {
        decision = "NO_LOCAL_CANDIDATE";
        reason = "NO_LOCAL_FIXTURE_WITHIN_30_MINUTES";
      } else if (reversed.length > 0 && direct.length === 0) {
        reason = "HOME_AWAY_REVERSED";
      } else if (direct.length === 0) {
        if (!evidenceSelected) reason = "TEAM_IDENTITY_NOT_VERIFIED";
        else if (stage.status === "CONFLICT") {
          decision = "COMPETITION_STAGE_CONFLICT";
          reason = "COMPETITION_STAGE_CONFLICT";
        } else if (existing.status === "CONFLICT") {
          decision = "LEAGUE_MAPPING_CONFLICT";
          reason = "LEAGUE_MAPPING_CONFLICT";
        } else if (existing.status === "VERIFIED_EXISTING") {
          decision = "VERIFIED_EXISTING";
          reason = "VERIFIED_EXISTING_FROM_CROSS_ENTRY_EVIDENCE";
        } else {
          decision = "SAFE_OFFICIAL_LEAGUE_MAPPING";
          reason = "VERIFIED_MATCH_EVIDENCE_FROM_SAME_OFFICIAL_LEAGUE";
        }
      } else if (direct.length > 1) {
        reason = "MULTIPLE_VERIFIED_LINEUPS";
      } else if (providerLeagueIds.length !== 1 || selected?.apiLeagueId == null) {
        reason = "PROVIDER_LEAGUE_NOT_UNIQUE";
      } else if (stage.status === "CONFLICT") {
        decision = "COMPETITION_STAGE_CONFLICT";
        reason = "COMPETITION_STAGE_CONFLICT";
      } else if (existing.status === "CONFLICT") {
        decision = "LEAGUE_MAPPING_CONFLICT";
        reason = "LEAGUE_MAPPING_CONFLICT";
      } else if (existing.status === "VERIFIED_EXISTING") {
        decision = "VERIFIED_EXISTING";
        reason = "VERIFIED_EXISTING";
      } else {
        decision = "SAFE_OFFICIAL_LEAGUE_MAPPING";
        reason = "UNIQUE_VERIFIED_TEAM_PAIR_AND_PROVIDER_LEAGUE";
      }

      rows.push({
        entryId: entry.id,
        businessDate: entry.businessDate,
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        officialLeague: entry.leagueName,
        officialHome: entry.homeTeamName,
        officialAway: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        matcherStatus: entry.matchStatus,
        matcherReason: entry.matchReason,
        candidateCount: candidates.length,
        verifiedDirectCandidateCount: direct.length,
        candidateProviderLeagueIds: providerLeagueIds,
        decision,
        reason,
        selectedCandidate: selected,
        mappingEvidence: sameLeagueEvidence,
        existingMapping: existing,
        competitionStage: stage,
        candidates,
      });
    }

    this.invalidateCrossEntryConflicts(rows);
    const officialLeagueCount = new Set(rows.map((row) => normalizeTeamName(row.officialLeague))).size;
    const safeKeys = new Set(rows.filter((row) => row.decision === "SAFE_OFFICIAL_LEAGUE_MAPPING").map((row) => `${normalizeTeamName(row.officialLeague)}:${row.selectedCandidate.apiLeagueId}`));
    const growthLimit = Math.max(1, Math.ceil(officialLeagueCount * 0.75));
    const growthStatus = safeKeys.size > growthLimit ? "LEAGUE_IDENTITY_GROWTH_ANOMALY" : "PASS";

    return {
      businessDate,
      externalApiRequests: 0,
      officialEntries: entries.length,
      officialUniqueLeagues: officialLeagueCount,
      existingMappings: rows.filter((row) => row.decision === "VERIFIED_EXISTING").length,
      safeMappings: safeKeys.size,
      conflicts: rows.filter((row) => row.decision === "LEAGUE_MAPPING_CONFLICT").length,
      stageConflicts: rows.filter((row) => row.decision === "COMPETITION_STAGE_CONFLICT").length,
      manualReview: rows.filter((row) => row.decision === "MANUAL_REVIEW_REQUIRED").length,
      noCandidate: rows.filter((row) => row.decision === "NO_LOCAL_CANDIDATE").length,
      classifications: this.countBy(rows, "reason"),
      growthGuard: { status: growthStatus, growthLimit, proposedMappings: safeKeys.size, officialUniqueLeagues: officialLeagueCount },
      verifiedCrossEntryEvidence: verifiedEvidence,
      rows,
    };
  }

  async applySafe(businessDate: string) {
    const dryRun = await this.dryRun(businessDate);
    if (dryRun.growthGuard.status !== "PASS") {
      return { status: "LEAGUE_IDENTITY_GROWTH_ANOMALY", businessDate, externalApiRequests: 0, createdMappings: 0, dryRun };
    }
    const proposals = this.unique(
      dryRun.rows.filter((row: any) => row.decision === "SAFE_OFFICIAL_LEAGUE_MAPPING"),
      (row) => `${normalizeTeamName(row.officialLeague)}:${row.selectedCandidate.apiLeagueId}`,
    );
    let createdMappings = 0;
    const conflicts: any[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const row of proposals) {
        const candidate = row.selectedCandidate;
        const normalizedOfficialLeague = normalizeTeamName(row.officialLeague);
        const current = await tx.officialLeagueIdentity.findUnique({
          where: { providerName_normalizedOfficialLeague: { providerName: PROVIDER_TYPE, normalizedOfficialLeague } },
        });
        if (current) {
          if (current.providerLeagueId !== candidate.apiLeagueId || !current.verified) {
            conflicts.push({ officialLeague: row.officialLeague, providerLeagueId: candidate.apiLeagueId, current, reason: "OFFICIAL_LEAGUE_ALREADY_MAPPED" });
          }
          continue;
        }
        await tx.officialLeagueIdentity.create({
          data: {
            officialLeagueName: row.officialLeague,
            normalizedOfficialLeague,
            providerName: PROVIDER_TYPE,
            providerLeagueId: candidate.apiLeagueId,
            canonicalLeagueId: candidate.apiLeagueId,
            competitionStage: row.competitionStage.officialStage,
            verified: true,
            evidenceType: "VERIFIED_MATCH_TEAM_PAIR",
            evidence: {
              candidateLeagueName: candidate.apiLeagueName,
              mappingEvidence: row.mappingEvidence,
              selectedFixtureId: candidate.fixtureId,
              selectedMatchId: candidate.matchId,
              timeDiffMinutes: candidate.timeDiffMinutes,
              externalApiRequests: 0,
            },
          },
        });
        createdMappings += 1;
      }
    });
    this.leagues.clearCache();
    const result = {
      status: conflicts.length ? "PARTIAL" : "SUCCESS",
      businessDate,
      externalApiRequests: 0,
      createdMappings,
      existingMappings: dryRun.existingMappings,
      conflicts,
      manualReview: dryRun.manualReview,
      noCandidate: dryRun.noCandidate,
      dryRun,
    };
    await this.prisma.syncLog.create({
      data: {
        provider: "DAILY_BOOTSTRAP",
        type: "BOOTSTRAP_LEAGUE_IDENTITY_RESOLVER",
        syncType: SyncType.MATCH,
        status: conflicts.length ? SyncStatus.FAILED : SyncStatus.SUCCESS,
        requestCount: 0,
        successCount: createdMappings,
        failedCount: conflicts.length + dryRun.manualReview + dryRun.noCandidate + dryRun.stageConflicts,
        recordCount: dryRun.officialEntries,
        message: JSON.stringify({ businessDate, createdMappings, conflicts, manualReview: dryRun.manualReview, noCandidate: dryRun.noCandidate, stageConflicts: dryRun.stageConflicts, growthGuard: dryRun.growthGuard, externalApiRequests: 0 }),
      },
    });
    return result;
  }

  private async evaluateCandidate(entry: any, match: Candidate, providerName?: string) {
    const [home, away, reversedHome, reversedAway] = await Promise.all([
      this.teams.compare(entry.homeTeamName, match.homeTeam),
      this.teams.compare(entry.awayTeamName, match.awayTeam),
      this.teams.compare(entry.homeTeamName, match.awayTeam),
      this.teams.compare(entry.awayTeamName, match.homeTeam),
    ]);
    const source = match.dataSources.find((item) => !providerName || item.providerName === providerName) ?? match.dataSources[0];
    return {
      matchId: match.id,
      fixtureId: source?.externalId ?? null,
      kickoff: match.matchTimeUTC.toISOString(),
      timeDiffMinutes: Number((Math.abs(match.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000).toFixed(2)),
      apiLeagueId: match.leagueId,
      apiLeagueName: match.league,
      apiSeason: null,
      apiSeasonEvidence: "NOT_STORED_IN_LOCAL_MATCH_MODEL",
      officialLeagueName: entry.leagueName,
      officialMarketType: entry.marketType,
      homeTeam: { id: match.homeTeam.id, name: match.homeTeam.name, nameZh: match.homeTeamNameZh },
      awayTeam: { id: match.awayTeam.id, name: match.awayTeam.name, nameZh: match.awayTeamNameZh },
      teamIdentity: {
        home: { verified: home.eligibleForAutoMatch, level: home.level, confidence: home.confidence, evidence: home.evidence },
        away: { verified: away.eligibleForAutoMatch, level: away.level, confidence: away.confidence, evidence: away.evidence },
        reversedHome: { verified: reversedHome.eligibleForAutoMatch, level: reversedHome.level, evidence: reversedHome.evidence },
        reversedAway: { verified: reversedAway.eligibleForAutoMatch, level: reversedAway.level, evidence: reversedAway.evidence },
      },
      homeAwayReversed: reversedHome.eligibleForAutoMatch && reversedAway.eligibleForAutoMatch,
    };
  }

  private existingMapping(officialLeague: string, providerLeagueId: number | null, providerName: string, mappings: any[], translations: any[], identities: any[]) {
    const official = normalizeTeamName(officialLeague);
    const identity = identities.find((row) => row.providerName === PROVIDER_TYPE && row.normalizedOfficialLeague === official) ?? null;
    const officialMappings = mappings.filter((row) => normalizeTeamName(row.leagueNameZh) === official || normalizeTeamName(row.leagueNameEn) === official);
    const providerMapping = providerLeagueId == null ? null : mappings.find((row) => row.leagueId === providerLeagueId) ?? null;
    const translationRows = translations.filter((row) => normalizeTeamName(row.apiName) === official || normalizeTeamName(row.zhName) === official);
    if (identity && (!identity.verified || identity.providerLeagueId !== providerLeagueId)) return { status: "CONFLICT", officialIdentity: identity, officialMappings, providerMapping, translations: translationRows };
    if (identity?.verified && identity.providerLeagueId === providerLeagueId) return { status: "VERIFIED_EXISTING", officialIdentity: identity, officialMappings, providerMapping, translations: translationRows };
    if (officialMappings.some((row) => row.leagueId !== providerLeagueId)) return { status: "CONFLICT", officialMappings, providerMapping, translations: translationRows };
    if (providerMapping && providerMapping.leagueId === providerLeagueId && (normalizeTeamName(providerMapping.leagueNameZh) === official || normalizeTeamName(providerMapping.leagueNameEn) === official)) return { status: "VERIFIED_EXISTING", officialMappings, providerMapping, translations: translationRows };
    return { status: "MISSING", officialIdentity: null, providerName, officialMappings, providerMapping, translations: translationRows };
  }

  private competitionStage(officialLeague: string, providerLeague: string) {
    const exactQualificationNames = new Set(["Champions League Qualification", "UEFA Champions League Qualification", "欧冠资格赛", "欧洲冠军联赛资格赛"]);
    const officialStage = exactQualificationNames.has(officialLeague) ? "QUALIFICATION" : null;
    const providerStage = exactQualificationNames.has(providerLeague) ? "QUALIFICATION" : null;
    if (officialStage && providerStage && officialStage !== providerStage) return { status: "CONFLICT", officialStage, providerStage };
    if ((officialStage && !providerStage) || (!officialStage && providerStage)) return { status: "CONFLICT", officialStage, providerStage };
    return { status: "NOT_AVAILABLE_LOCAL_MODEL", officialStage, providerStage, evidence: "Match does not persist competition stage/round; no fuzzy stage inference was used" };
  }

  private invalidateCrossEntryConflicts(rows: any[]) {
    const byOfficial = new Map<string, Set<number>>();
    for (const row of rows) {
      if (row.decision !== "SAFE_OFFICIAL_LEAGUE_MAPPING") continue;
      const key = normalizeTeamName(row.officialLeague);
      byOfficial.set(key, new Set([...(byOfficial.get(key) ?? []), row.selectedCandidate.apiLeagueId]));
    }
    for (const row of rows) {
      if (row.decision !== "SAFE_OFFICIAL_LEAGUE_MAPPING") continue;
      if ((byOfficial.get(normalizeTeamName(row.officialLeague))?.size ?? 0) > 1) {
        row.decision = "LEAGUE_MAPPING_CONFLICT";
        row.reason = "OFFICIAL_LEAGUE_POINTS_TO_MULTIPLE_PROVIDER_LEAGUES";
      }
    }
  }

  private countBy(rows: Array<Record<string, any>>, key: string) {
    return Object.fromEntries([...new Set(rows.map((row) => row[key]))].map((value) => [value, rows.filter((row) => row[key] === value).length]));
  }

  private unique<T>(rows: T[], key: (row: T) => string) {
    return [...new Map(rows.map((row) => [key(row), row])).values()];
  }
}
