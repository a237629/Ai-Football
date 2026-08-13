import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

type MappingCategory = "NO_DATASOURCE" | "NO_CANONICAL_TEAM" | "TEAM_EXISTS_BUT_PROVIDER_ID_MISSING" | "AMBIGUOUS_MAPPING" | "OTHER";
type MappingDecision = "SAFE_PROVIDER_TEAM_MAPPING" | "MANUAL_REVIEW_REQUIRED" | "PROVIDER_ID_CONFLICT" | "ALREADY_BOUND";

@Injectable()
export class TeamProviderMappingService {
  private readonly providerName = "API_FOOTBALL";

  constructor(private readonly prisma: PrismaService) {}

  async audit() {
    const log = await this.prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_STANDINGS" }, orderBy: { createdAt: "desc" } });
    if (!log) throw new NotFoundException("没有可审计的 standings 同步记录");
    const result = JSON.parse(log.message) as any;
    const mappings = Array.isArray(result.mappingRequired) ? result.mappingRequired : [];
    const teams = await this.prisma.team.findMany({
      include: {
        aliases: true,
        providerSources: true,
        homeMatches: { select: { leagueId: true, dataSources: true } },
        awayMatches: { select: { leagueId: true, dataSources: true } },
      },
    });
    const standingRows = await this.prisma.leagueStanding.findMany({
      where: { OR: mappings.map((item: any) => ({ leagueId: Number(item.leagueId), season: Number(item.season) })) },
      select: { leagueId: true, season: true, rank: true },
    });
    const missingRanks = new Map<string, number[]>();
    for (const league of result.leagueResults ?? []) {
      const key = `${league.leagueId}:${league.season}`;
      const present = new Set(standingRows.filter((row) => `${row.leagueId}:${row.season}` === key).map((row) => row.rank));
      missingRanks.set(key, Array.from({ length: Number(league.rawCount) }, (_, index) => index + 1).filter((rank) => !present.has(rank)));
    }
    const rankCursor = new Map<string, number>();
    const rows = mappings.map((item: any) => {
      const leagueId = Number(item.leagueId);
      const season = Number(item.season);
      const providerTeamId = String(item.providerTeamId);
      const key = `${leagueId}:${season}`;
      const cursor = rankCursor.get(key) ?? 0;
      rankCursor.set(key, cursor + 1);
      const candidates = teams.filter((team) => {
        const logoMatch = [team.logo, team.logoUrl].some((value) => this.logoTeamId(value) === providerTeamId);
        const identityMatch = team.providerSources.some((source) => source.providerName === this.providerName && source.externalId === providerTeamId && source.verified);
        const legacyVerified = team.aliases.some((alias) => alias.apiTeamId === providerTeamId && alias.verified);
        return logoMatch || identityMatch || legacyVerified || this.normalize(team.name) === this.normalize(item.teamName) || team.aliases.some((alias) => this.normalize(alias.alias) === this.normalize(item.teamName));
      }).map((team) => {
        const providerSources = team.providerSources.filter((source) => source.providerName === this.providerName);
        const sameLeagueApiMatches = [...team.homeMatches, ...team.awayMatches].filter((match) => match.leagueId === leagueId && match.dataSources.some((source) => /api.?football/i.test(source.providerName))).length;
        return {
          teamId: team.id,
          teamName: team.name,
          logoProviderId: [team.logo, team.logoUrl].map((value) => this.logoTeamId(value)).find(Boolean) ?? null,
          sameLeagueApiMatches,
          providerSources: providerSources.map((source) => ({ externalId: source.externalId, verified: source.verified })),
          verifiedLegacyAliases: team.aliases.filter((alias) => alias.apiTeamId === providerTeamId && alias.verified).map((alias) => alias.id),
          exactStoredName: this.normalize(team.name) === this.normalize(item.teamName),
        };
      });
      const explicit = candidates.filter((candidate) => candidate.logoProviderId === providerTeamId || candidate.providerSources.some((source) => source.externalId === providerTeamId && source.verified) || candidate.verifiedLegacyAliases.length > 0);
      const conflicts = candidates.filter((candidate) => candidate.providerSources.some((source) => source.externalId !== providerTeamId));
      let category: MappingCategory;
      let decision: MappingDecision;
      let reason: string;
      if (conflicts.length) {
        category = "OTHER";
        decision = "PROVIDER_ID_CONFLICT";
        reason = "canonical Team 已绑定不同 API_FOOTBALL externalId";
      } else if (explicit.length > 1) {
        category = "AMBIGUOUS_MAPPING";
        decision = "MANUAL_REVIEW_REQUIRED";
        reason = "同一 providerTeamId 存在多个强证据候选";
      } else if (explicit.length === 1 && explicit[0].providerSources.some((source) => source.externalId === providerTeamId && source.verified)) {
        category = "TEAM_EXISTS_BUT_PROVIDER_ID_MISSING";
        decision = "ALREADY_BOUND";
        reason = "Team provider identity 已存在";
      } else if (explicit.length === 1 && explicit[0].logoProviderId === providerTeamId && explicit[0].sameLeagueApiMatches > 0) {
        category = "TEAM_EXISTS_BUT_PROVIDER_ID_MISSING";
        decision = "SAFE_PROVIDER_TEAM_MAPPING";
        reason = "持久化 API team logo ID 精确一致，且存在同联赛 API-Football Match";
      } else if (candidates.length) {
        category = "NO_DATASOURCE";
        decision = "MANUAL_REVIEW_REQUIRED";
        reason = "只有名称候选，没有 providerTeamId 强证据";
      } else {
        category = "NO_CANONICAL_TEAM";
        decision = "MANUAL_REVIEW_REQUIRED";
        reason = "本地不存在 canonical Team 候选";
      }
      return {
        leagueId,
        season,
        providerTeamId,
        providerTeamName: String(item.teamName),
        standingRank: missingRanks.get(key)?.[cursor] ?? null,
        category,
        decision,
        safeTeamId: ["SAFE_PROVIDER_TEAM_MAPPING", "ALREADY_BOUND"].includes(decision) ? explicit[0]?.teamId ?? null : null,
        reason,
        candidates,
      };
    });
    return {
      sourceSyncLogId: log.id,
      mappingRequests: 0,
      externalApiRequests: 0,
      count: rows.length,
      classifications: this.countBy(rows, "category"),
      decisions: this.countBy(rows, "decision"),
      conflicts: rows.filter((row: { decision: MappingDecision }) => row.decision === "PROVIDER_ID_CONFLICT"),
      manualReview: rows.filter((row: { decision: MappingDecision }) => row.decision === "MANUAL_REVIEW_REQUIRED"),
      rows,
    };
  }

  async applySafeMappings() {
    const audit = await this.audit();
    let created = 0;
    let alreadyBound = 0;
    const conflicts: typeof audit.rows = [];
    const applied: Array<{ providerTeamId: string; teamId: number; status: string }> = [];
    for (const row of audit.rows) {
      if (row.decision === "ALREADY_BOUND") { alreadyBound += 1; continue; }
      if (row.decision !== "SAFE_PROVIDER_TEAM_MAPPING" || row.safeTeamId == null) continue;
      const [byExternal, byTeam] = await Promise.all([
        this.prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: this.providerName, externalId: row.providerTeamId } } }),
        this.prisma.teamDataSource.findUnique({ where: { teamId_providerName: { teamId: row.safeTeamId, providerName: this.providerName } } }),
      ]);
      if ((byExternal && byExternal.teamId !== row.safeTeamId) || (byTeam && byTeam.externalId !== row.providerTeamId)) {
        conflicts.push({ ...row, decision: "PROVIDER_ID_CONFLICT", reason: "写入前唯一约束复核发现 provider identity 冲突" });
        continue;
      }
      if (byExternal || byTeam) { alreadyBound += 1; continue; }
      await this.prisma.teamDataSource.create({
        data: {
          teamId: row.safeTeamId,
          providerName: this.providerName,
          externalId: row.providerTeamId,
          verified: true,
          evidenceType: "SAFE_PROVIDER_TEAM_MAPPING",
          evidence: JSON.stringify({ providerTeamName: row.providerTeamName, logoProviderId: row.providerTeamId, sameLeagueApiMatch: true, sourceSyncLogId: audit.sourceSyncLogId }),
          sourceLeagueId: row.leagueId,
        },
      });
      created += 1;
      applied.push({ providerTeamId: row.providerTeamId, teamId: row.safeTeamId, status: "SAFE_DATASOURCE_BIND" });
    }
    return {
      status: conflicts.length || audit.manualReview.length ? "PARTIAL" : "SUCCESS",
      mappingRequests: 0,
      externalApiRequests: 0,
      audited: audit.count,
      created,
      alreadyBound,
      conflicts,
      manualReview: audit.manualReview,
      teamAliasCreated: 0,
      applied,
    };
  }

  private logoTeamId(value: string | null) { return String(value ?? "").match(/\/teams\/(\d+)\.(?:png|webp|svg)(?:\?|$)/i)?.[1] ?? null; }
  private normalize(value: string) { return String(value ?? "").normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/[\s._'’`-]+/g, ""); }
  private countBy(rows: Array<Record<string, any>>, key: string) { return Object.fromEntries([...new Set(rows.map((row) => row[key]))].map((value) => [value, rows.filter((row) => row[key] === value).length])); }
}
