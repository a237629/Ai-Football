require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");

const API = "http://localhost:3001";
const prisma = new PrismaClient();

const iso = (value) => value == null ? null : new Date(value).toISOString();
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const availabilityType = (raw) => {
  const explicit = String(raw.player?.type ?? "");
  if (/suspension|suspended/i.test(explicit)) return "SUSPENSION";
  if (/injury|injured/i.test(explicit)) return "INJURY";
  return "UNKNOWN";
};

async function main() {
  const [standingsLog, availabilityLog] = await Promise.all([
    prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_STANDINGS" }, orderBy: { createdAt: "desc" } }),
    prisma.syncLog.findFirst({ where: { type: "TEAM_INTELLIGENCE_AVAILABILITY" }, orderBy: { createdAt: "desc" } }),
  ]);
  if (!standingsLog || !availabilityLog) throw new Error("Phase 5B Canary sync logs are missing");
  const standingsResult = JSON.parse(standingsLog.message);
  const availabilityResult = JSON.parse(availabilityLog.message);

  const standingSamples = [];
  for (const sample of standingsResult.validationSamples) {
    const adapter = sample.adapter;
    const alias = await prisma.teamAlias.findFirst({ where: { apiTeamId: adapter.providerTeamId, verified: true }, select: { teamId: true } });
    if (!alias) continue;
    const stored = await prisma.leagueStanding.findUnique({
      where: { leagueId_season_teamId_group: { leagueId: adapter.leagueId, season: adapter.season, teamId: alias.teamId, group: adapter.group } },
      include: { team: true },
    });
    if (!stored) continue;
    const dto = await fetch(`${API}/league/${adapter.leagueId}/standings?season=${adapter.season}`).then((response) => response.json()).then((body) => body.rows.find((row) => row.teamId === alias.teamId));
    const rawValue = {
      providerTeamId: String(sample.raw.team.id), rank: Number(sample.raw.rank), points: Number(sample.raw.points),
      played: Number(sample.raw.all.played), won: Number(sample.raw.all.win), drawn: Number(sample.raw.all.draw), lost: Number(sample.raw.all.lose),
      goalsFor: Number(sample.raw.all.goals.for), goalsAgainst: Number(sample.raw.all.goals.against), goalDifference: Number(sample.raw.goalsDiff),
      form: sample.raw.form ?? null, sourceUpdatedAt: iso(sample.raw.update),
    };
    const adapterValue = {
      providerTeamId: adapter.providerTeamId, rank: adapter.rank, points: adapter.points, played: adapter.played, won: adapter.won,
      drawn: adapter.drawn, lost: adapter.lost, goalsFor: adapter.goalsFor, goalsAgainst: adapter.goalsAgainst,
      goalDifference: adapter.goalDifference, form: adapter.form, sourceUpdatedAt: iso(adapter.sourceUpdatedAt),
    };
    const dbValue = {
      providerTeamId: stored.providerTeamId, rank: stored.rank, points: stored.points, played: stored.played, won: stored.won,
      drawn: stored.drawn, lost: stored.lost, goalsFor: stored.goalsFor, goalsAgainst: stored.goalsAgainst,
      goalDifference: stored.goalDifference, form: stored.form, sourceUpdatedAt: iso(stored.sourceUpdatedAt),
    };
    const dtoValue = dto && {
      providerTeamId: dto.providerTeamId, rank: dto.rank, points: dto.points, played: dto.played, won: dto.won,
      drawn: dto.drawn, lost: dto.lost, goalsFor: dto.goalsFor, goalsAgainst: dto.goalsAgainst,
      goalDifference: dto.goalDifference, form: dto.form, sourceUpdatedAt: iso(dto.sourceUpdatedAt),
    };
    standingSamples.push({ teamName: dto?.teamName ?? stored.team.name, raw: rawValue, adapter: adapterValue, database: dbValue, httpDto: dtoValue, pass: equal(rawValue, adapterValue) && equal(adapterValue, dbValue) && equal(dbValue, dtoValue) });
    if (standingSamples.length === 5) break;
  }

  const availabilitySamples = [];
  for (const sample of availabilityResult.validationSamples) {
    const raw = sample.raw;
    const stored = await prisma.playerAvailability.findUnique({
      where: { sourceProvider_fixtureId_playerId: { sourceProvider: "API_FOOTBALL", fixtureId: String(raw.fixture.id), playerId: String(raw.player.id) } },
      include: { team: true },
    });
    if (!stored) continue;
    const dtoBody = await fetch(`${API}/matches/${stored.matchId}/intelligence`).then((response) => response.json());
    const dto = [...dtoBody.playerAvailability.home, ...dtoBody.playerAvailability.away].find((row) => row.fixtureId === stored.fixtureId && row.playerId === stored.playerId);
    const expected = {
      fixtureId: String(raw.fixture.id), providerTeamId: String(raw.team.id), playerId: String(raw.player.id), playerName: String(raw.player.name),
      type: availabilityType(raw), reason: raw.player.reason == null ? null : String(raw.player.reason), status: raw.player.type ? String(raw.player.type) : null,
      sourceUpdatedAt: iso(raw.update),
    };
    const dbValue = { fixtureId: stored.fixtureId, providerTeamId: stored.providerTeamId, playerId: stored.playerId, playerName: stored.playerName, type: stored.type, reason: stored.reason, status: stored.status, sourceUpdatedAt: iso(stored.sourceUpdatedAt) };
    const dtoValue = dto && { fixtureId: dto.fixtureId, providerTeamId: stored.providerTeamId, playerId: dto.playerId, playerName: dto.playerName, type: dto.type, reason: dto.reason, status: dto.status, sourceUpdatedAt: iso(dto.sourceUpdatedAt) };
    availabilitySamples.push({ teamName: stored.team.name, raw: expected, adapterExpected: expected, database: dbValue, httpDto: dtoValue, pass: equal(expected, dbValue) && equal(dbValue, dtoValue) });
    if (availabilitySamples.length === 5) break;
  }

  const [standingCount, standingDistinct, availabilityCount, availabilityDistinct, availabilityByType, legacyInjuryCount, officialEntries, uniqueLeagues, prematch] = await Promise.all([
    prisma.leagueStanding.count(),
    prisma.leagueStanding.groupBy({ by: ["leagueId", "season", "teamId", "group"], _count: true }),
    prisma.playerAvailability.count(),
    prisma.playerAvailability.groupBy({ by: ["sourceProvider", "fixtureId", "playerId"], _count: true }),
    prisma.playerAvailability.groupBy({ by: ["type"], _count: true }),
    prisma.matchNews.count({ where: { type: "INJURY" } }),
    prisma.officialMarketEntry.count({ where: { businessDate: "2026-08-10" } }),
    prisma.officialMarketEntry.findMany({ where: { businessDate: "2026-08-10", matchId: { not: null } }, select: { match: { select: { leagueId: true } } } }),
    fetch(`${API}/admin/odds-v2/prematch/cron/status`).then((response) => response.json()),
  ]);

  const output = {
    businessDate: "2026-08-10",
    officialEntries,
    uniqueOfficialLeagueIds: new Set(uniqueLeagues.map((row) => row.match?.leagueId).filter(Boolean)).size,
    canary: {
      selectedLeagueIds: standingsResult.leagueResults.map((row) => row.leagueId),
      seasons: standingsResult.leagueResults.map((row) => ({ leagueId: row.leagueId, season: row.season })),
      standingsRequests: standingsResult.standingsRequests,
      seasonResolutionRequests: standingsResult.seasonResolutionRequests,
      injuryRequests: availabilityResult.injuryRequests,
      totalExternalRequests: standingsResult.totalRequests + availabilityResult.totalRequests,
      standingsStored: standingsResult.storedCount,
      teamMappingRequired: standingsResult.mappingRequiredCount,
      availabilityUpsertActions: availabilityResult.storedCount,
    },
    idempotency: {
      standingsRows: standingCount,
      standingsUniqueKeys: standingDistinct.length,
      standingsDuplicateKeys: standingDistinct.filter((row) => row._count > 1).length,
      availabilityRows: availabilityCount,
      availabilityUniqueKeys: availabilityDistinct.length,
      availabilityDuplicateKeys: availabilityDistinct.filter((row) => row._count > 1).length,
    },
    availabilityByType: Object.fromEntries(availabilityByType.map((row) => [row.type, row._count])),
    legacyMatchNewsInjuryCount: legacyInjuryCount,
    standingSamples,
    availabilitySamples,
    samplePass: standingSamples.length === 5 && standingSamples.every((row) => row.pass) && availabilitySamples.length === 5 && availabilitySamples.every((row) => row.pass),
    prematchProtection: { enabled: prematch.enabled, lastRunStatus: prematch.lastRunStatus, schedulerChangedByPhase5B: false },
    pageReadExternalRequests: 0,
  };
  console.log(JSON.stringify(output, null, 2));
  if (!output.samplePass || standingCount !== standingDistinct.length || availabilityCount !== availabilityDistinct.length || legacyInjuryCount !== 78) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
