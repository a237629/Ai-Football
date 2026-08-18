require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const normalize = (value) => String(value ?? "").normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/[\s._'’`-]+/g, "");
const logoTeamId = (value) => String(value ?? "").match(/\/teams\/(\d+)\.(?:png|webp|svg)(?:\?|$)/i)?.[1] ?? null;

async function main() {
  const log = await prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_STANDINGS" }, orderBy: { createdAt: "desc" } });
  if (!log) throw new Error("No standings sync log");
  const result = JSON.parse(log.message);
  const teams = await prisma.team.findMany({
    include: {
      aliases: true,
      homeMatches: { select: { leagueId: true, dataSources: true }, take: 200 },
      awayMatches: { select: { leagueId: true, dataSources: true }, take: 200 },
    },
  });
  const standingRows = await prisma.leagueStanding.findMany({ where: { leagueId: { in: [113, 283, 94] }, season: 2026 } });
  const missingRanks = new Map();
  for (const league of result.leagueResults) {
    const present = new Set(standingRows.filter((row) => row.leagueId === league.leagueId).map((row) => row.rank));
    missingRanks.set(league.leagueId, Array.from({ length: league.rawCount }, (_, index) => index + 1).filter((rank) => !present.has(rank)));
  }
  const rankIndex = new Map();
  const audit = result.mappingRequired.map((item) => {
    const index = rankIndex.get(item.leagueId) ?? 0;
    rankIndex.set(item.leagueId, index + 1);
    const providerTeamId = String(item.providerTeamId);
    const exactName = teams.filter((team) => normalize(team.name) === normalize(item.teamName) || team.aliases.some((alias) => normalize(alias.alias) === normalize(item.teamName)));
    const logo = teams.filter((team) => [team.logo, team.logoUrl].some((value) => logoTeamId(value) === providerTeamId));
    const aliasId = teams.filter((team) => team.aliases.some((alias) => alias.apiTeamId === providerTeamId));
    const candidates = [...new Map([...logo, ...aliasId, ...exactName].map((team) => [team.id, team])).values()].map((team) => {
      const apiIds = [...new Set(team.aliases.filter((alias) => alias.apiTeamId).map((alias) => alias.apiTeamId))];
      const sameLeagueApiMatches = [...team.homeMatches, ...team.awayMatches].filter((match) => match.leagueId === item.leagueId && match.dataSources.some((source) => /api.?football/i.test(source.providerName))).length;
      return {
        teamId: team.id,
        teamName: team.name,
        evidence: {
          logoProviderId: [team.logo, team.logoUrl].map(logoTeamId).find(Boolean) ?? null,
          aliasesWithProviderId: team.aliases.filter((alias) => alias.apiTeamId === providerTeamId).map((alias) => ({ id: alias.id, alias: alias.alias, verified: alias.verified, source: alias.source })),
          exactStoredName: normalize(team.name) === normalize(item.teamName),
          exactAliasName: team.aliases.some((alias) => normalize(alias.alias) === normalize(item.teamName)),
          sameLeagueApiMatches,
          existingProviderIds: apiIds,
        },
      };
    });
    const safe = candidates.filter((candidate) => candidate.evidence.logoProviderId === providerTeamId || candidate.evidence.aliasesWithProviderId.some((alias) => alias.verified));
    const conflicts = candidates.filter((candidate) => candidate.evidence.existingProviderIds.some((id) => id !== providerTeamId && candidate.evidence.aliasesWithProviderId.length === 0));
    const category = safe.length > 1 ? "AMBIGUOUS_MAPPING"
      : conflicts.length ? "OTHER"
      : safe.length === 1 ? "TEAM_EXISTS_BUT_PROVIDER_ID_MISSING"
      : candidates.length ? "NO_DATASOURCE"
      : "NO_CANONICAL_TEAM";
    const decision = safe.length === 1 && conflicts.length === 0 ? "SAFE_PROVIDER_TEAM_MAPPING" : "MANUAL_REVIEW_REQUIRED";
    return {
      leagueId: item.leagueId,
      season: item.season,
      providerTeamId,
      providerTeamName: item.teamName,
      standingRank: missingRanks.get(item.leagueId)?.[index] ?? null,
      category,
      decision,
      safeTeamId: decision === "SAFE_PROVIDER_TEAM_MAPPING" ? safe[0].teamId : null,
      candidates,
      reason: safe.length === 1 ? "providerTeamId is explicitly present in a persisted API team logo URL or verified alias" : candidates.length ? "local name candidate exists but no explicit providerTeamId proof" : "no local canonical Team candidate",
    };
  });
  console.log(JSON.stringify({
    generatedAt: new Date().toISOString(),
    externalApiRequests: 0,
    dataSourceSchema: "MATCH_ONLY",
    sourceLogId: log.id,
    count: audit.length,
    classifications: Object.fromEntries([...new Set(audit.map((row) => row.category))].map((category) => [category, audit.filter((row) => row.category === category).length])),
    decisions: Object.fromEntries([...new Set(audit.map((row) => row.decision))].map((decision) => [decision, audit.filter((row) => row.decision === decision).length])),
    audit,
  }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
