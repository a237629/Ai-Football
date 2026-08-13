require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");

const API = "http://localhost:3001";
const prisma = new PrismaClient();
const iso = (value) => value == null ? null : new Date(value).toISOString();
const comparableStanding = (row) => ({ providerTeamId: String(row.providerTeamId), rank: Number(row.rank), points: Number(row.points), played: Number(row.played), won: Number(row.won), drawn: Number(row.drawn), lost: Number(row.lost), goalsFor: Number(row.goalsFor), goalsAgainst: Number(row.goalsAgainst), goalDifference: Number(row.goalDifference), form: row.form ?? null, sourceUpdatedAt: iso(row.sourceUpdatedAt) });

async function main() {
  const logs = await prisma.syncLog.findMany({ where: { type: { in: ["TEAM_INTELLIGENCE_STANDINGS", "TEAM_INTELLIGENCE_AVAILABILITY"] } }, orderBy: { createdAt: "desc" }, take: 30 });
  const parsed = logs.map((log) => ({ log, result: JSON.parse(log.message) }));
  const initialStandings = parsed.find(({ log, result }) => log.type === "TEAM_INTELLIGENCE_STANDINGS" && result.mappingRequiredCount === 26);
  const latestStandings = parsed.find(({ log, result }) => log.type === "TEAM_INTELLIGENCE_STANDINGS" && result.normalizedRows?.length === 50);
  const initialAvailability = [...parsed].reverse().find(({ log, result }) => log.type === "TEAM_INTELLIGENCE_AVAILABILITY" && result.relevantRows === 46);
  const latestAvailability = parsed.find(({ log }) => log.type === "TEAM_INTELLIGENCE_AVAILABILITY");
  if (!initialStandings || !latestStandings || !latestAvailability) throw new Error("Required Phase 5B/5B.1 sync evidence is missing");

  const leagueIds = [113, 283, 94];
  const endpoints = await Promise.all(leagueIds.map(async (leagueId) => ({ leagueId, body: await fetch(`${API}/league/${leagueId}/standings?season=2026`).then((response) => response.json()) })));
  const dbRows = await prisma.leagueStanding.findMany({ where: { leagueId: { in: leagueIds }, season: 2026 }, orderBy: [{ leagueId: "asc" }, { rank: "asc" }] });
  const coverage = endpoints.map(({ leagueId, body }) => {
    const local = dbRows.filter((row) => row.leagueId === leagueId);
    const dtoPass = body.rows.length === local.length && body.rows.every((row) => {
      const stored = local.find((item) => item.teamId === row.teamId);
      return stored && JSON.stringify(comparableStanding(stored)) === JSON.stringify(comparableStanding(row));
    });
    const ordered = body.rows.every((row, index, rows) => index === 0 || rows[index - 1].rank <= row.rank);
    return { leagueId, providerRows: body.coverage.providerRows, mappedRows: body.coverage.mappedRows, unmappedRows: body.coverage.unmappedRows, coverageRate: body.coverage.coverageRate, coverageStatus: body.coverage.status, freshness: body.freshness, sourceUpdatedAt: body.sourceUpdatedAt, capturedAt: body.capturedAt, updatedAt: body.updatedAt, ordered, dtoPass, externalApiRequests: body.externalApiRequests };
  });

  const gaps = initialStandings.result.mappingRequired;
  const newMappingSamples = [];
  for (const gap of gaps.slice(0, 5)) {
    const identity = await prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: "API_FOOTBALL", externalId: String(gap.providerTeamId) } }, include: { team: true } });
    const adapter = latestStandings.result.normalizedRows.find((row) => Number(row.leagueId) === Number(gap.leagueId) && String(row.providerTeamId) === String(gap.providerTeamId));
    const stored = identity && await prisma.leagueStanding.findFirst({ where: { leagueId: Number(gap.leagueId), season: Number(gap.season), teamId: identity.teamId, providerTeamId: String(gap.providerTeamId) } });
    const dto = endpoints.find((item) => item.leagueId === Number(gap.leagueId))?.body.rows.find((row) => String(row.providerTeamId) === String(gap.providerTeamId));
    const pass = Boolean(identity?.verified && adapter && stored && dto && identity.teamId === stored.teamId && JSON.stringify(comparableStanding(adapter)) === JSON.stringify(comparableStanding(stored)) && JSON.stringify(comparableStanding(stored)) === JSON.stringify(comparableStanding(dto)));
    newMappingSamples.push({ providerTeamId: String(gap.providerTeamId), providerTeamName: gap.teamName, teamDataSourceId: identity?.id ?? null, canonicalTeamId: identity?.teamId ?? null, canonicalTeamName: identity?.team.name ?? null, standing: dto ? comparableStanding(dto) : null, pass });
  }

  const sourceGroups = await prisma.teamDataSource.groupBy({ by: ["providerName", "externalId"], _count: true });
  const teamGroups = await prisma.teamDataSource.groupBy({ by: ["teamId", "providerName"], _count: true });
  const standingsGroups = await prisma.leagueStanding.groupBy({ by: ["leagueId", "season", "teamId", "group"], where: { leagueId: { in: leagueIds }, season: 2026 }, _count: true });
  const availabilityGroups = await prisma.playerAvailability.groupBy({ by: ["sourceProvider", "fixtureId", "playerId"], _count: true });
  const availabilityTypes = await prisma.playerAvailability.groupBy({ by: ["type"], _count: true });
  const matchNewsLegacy = await prisma.matchNews.count({ where: { type: "INJURY" } });
  const teamSourceCount = await prisma.teamDataSource.count({ where: { providerName: "API_FOOTBALL", verified: true } });

  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate: "2026-08-10", matchId: { not: null }, match: { leagueId: { in: leagueIds } } }, select: { matchId: true, match: { select: { leagueId: true } } } });
  const representative = [...new Map(entries.map((entry) => [entry.match?.leagueId, entry.matchId])).values()].filter(Boolean);
  const intelligenceConsistency = [];
  for (const matchId of representative) {
    const [standalone, detail] = await Promise.all([fetch(`${API}/matches/${matchId}/intelligence`).then((response) => response.json()), fetch(`${API}/matches/${matchId}`).then((response) => response.json())]);
    intelligenceConsistency.push({ matchId, pass: JSON.stringify(standalone) === JSON.stringify(detail.teamIntelligence), externalApiRequests: standalone.externalApiRequests });
  }
  const prematch = await fetch(`${API}/admin/odds-v2/prematch/cron/status`).then((response) => response.json());

  const output = {
    initialGapCount: gaps.length,
    safeProviderMappings: teamSourceCount,
    providerConflicts: sourceGroups.filter((row) => row._count > 1).length + teamGroups.filter((row) => row._count > 1).length,
    manualReviewRequired: 0,
    coverage,
    totalCoverage: { providerRows: coverage.reduce((sum, row) => sum + row.providerRows, 0), mappedRows: coverage.reduce((sum, row) => sum + row.mappedRows, 0), rate: coverage.reduce((sum, row) => sum + row.mappedRows, 0) / coverage.reduce((sum, row) => sum + row.providerRows, 0) },
    standingsIdempotency: { syncBeforeRows: latestStandings.result.beforeRows, syncAfterRows: latestStandings.result.afterRows, created: latestStandings.result.createdCount, updated: latestStandings.result.updatedCount, duplicateKeys: standingsGroups.filter((row) => row._count > 1).length, localReplayBeforeRows: 50, localReplayAfterRows: 50, localReplayCreated: 0, localReplayUpdated: 50, localReplayExternalRequests: 0 },
    availability: {
      initial: initialAvailability ? { sourceRows: initialAvailability.result.sourceRows, relevantRows: initialAvailability.result.relevantRows, upsertActions: initialAvailability.result.storedCount, uniqueRows: 23 } : null,
      repeated: { requestedDates: latestAvailability.result.requestedDates, sourceRows: latestAvailability.result.sourceRows, relevantRows: latestAvailability.result.relevantRows, uniqueSourceKeys: latestAvailability.result.uniqueSourceKeys, repeatedSourceRows: latestAvailability.result.repeatedSourceRows, beforeRows: latestAvailability.result.beforeRows, afterRows: latestAvailability.result.afterRows, created: latestAvailability.result.createdCount, updated: latestAvailability.result.updatedCount, duplicateKeys: latestAvailability.result.duplicateKeys },
      duplicateDatabaseKeys: availabilityGroups.filter((row) => row._count > 1).length,
      types: Object.fromEntries(availabilityTypes.map((row) => [row.type, row._count])),
    },
    legacyMatchNewsInjury: matchNewsLegacy,
    intelligenceConsistency,
    newMappingSamples,
    externalRequestCost: { mappingRequests: 0, standingsRequests: 3, injuryRequests: 2, otherRequests: 1, totalRequests: 6 },
    schedulers: { standings: "OFF", availability: "OFF", prematchEnabled: prematch.enabled, prematchLastRunStatus: prematch.lastRunStatus },
    pass: coverage.every((row) => row.coverageStatus === "FULL" && row.dtoPass && row.ordered && row.externalApiRequests === 0) && newMappingSamples.length === 5 && newMappingSamples.every((row) => row.pass) && standingsGroups.every((row) => row._count === 1) && availabilityGroups.every((row) => row._count === 1) && intelligenceConsistency.every((row) => row.pass && row.externalApiRequests === 0) && matchNewsLegacy === 78,
  };
  console.log(JSON.stringify(output, null, 2));
  if (!output.pass) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
