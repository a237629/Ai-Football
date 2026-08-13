import "dotenv/config";
import { MatchStatus, Prisma, PrismaClient, SyncStatus, SyncType } from "@prisma/client";
import { ApiFootballAdapter } from "../src/modules/data-provider/adapters/api-football.adapter";
import { ApiFootballProvider } from "../src/modules/data-provider/providers/api-football.provider";

const prisma = new PrismaClient();
const businessDate = "2026-08-12";
const providerName = "API_FOOTBALL";
const hardBudget = 20;
const seedTeams = [
  { label: "Premier League", providerTeamId: "42" },
  { label: "La Liga", providerTeamId: "541" },
  { label: "Serie A", providerTeamId: "505" },
  { label: "Bundesliga", providerTeamId: "157" },
  { label: "Ligue 1", providerTeamId: "85" },
  { label: "European", providerTeamId: "211" },
  { label: "Asian", providerTeamId: "2932" },
];

async function canonicalTeam(raw: any) {
  const externalId = String(raw?.id ?? "");
  const rawName = String(raw?.name ?? "").trim();
  if (!externalId || !rawName || /unknown|未知/i.test(rawName)) throw new Error(`UNSAFE_TEAM_IDENTITY:${externalId}:${rawName}`);
  const source = await prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName, externalId } } });
  if (source) return source.teamId;
  const sameName = await prisma.team.findUnique({ where: { name: rawName } });
  const team = sameName ?? await prisma.team.create({ data: { name: rawName, country: String(raw?.country ?? "Provider verified"), logo: raw?.logo ?? null, logoUrl: raw?.logo ?? null } });
  try {
    await prisma.teamDataSource.create({ data: { teamId: team.id, providerName, externalId, verified: true, evidenceType: "PHASE7E2_RAW_FIXTURE_PARTICIPANT", evidence: "API-Football real historical fixture participant payload" } });
    return team.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const raced = await prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName, externalId } } });
      if (raced) return raced.teamId;
    }
    throw error;
  }
}

async function main() {
  const existingRaw = await prisma.historicalFixtureRaw.count({ where: { provider: providerName } });
  if (existingRaw >= 10) {
    console.log(JSON.stringify({ phase: "7E.2", businessDate, mode: "CANARY", result: "REPLAY_ONLY", reason: "RAW_REPLAY_ALREADY_AVAILABLE", providerRequests: 0, persisted: existingRaw }, null, 2));
    return;
  }
  const alreadyUsed = await prisma.syncLog.aggregate({ where: { type: { in: ["PHASE7E_HISTORICAL_FORM_BACKFILL", "PHASE7E2_RAW_CAPTURE"] }, message: { contains: `\"businessDate\":\"${businessDate}\"` } }, _sum: { requestCount: true } });
  const consumedBefore = alreadyUsed._sum.requestCount ?? 0;
  if (consumedBefore + seedTeams.length > hardBudget) throw new Error(`BUDGET_EXCEEDED:${consumedBefore}+${seedTeams.length}>${hardBudget}`);
  await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "PROVIDER_REQUEST", status: "AVAILABLE", budgetLimit: hardBudget, budgetUsed: consumedBefore, mode: "CANARY", detailsJson: { remaining: hardBudget - consumedBefore } } });

  const config = await prisma.dataProviderConfig.findFirstOrThrow({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
  const provider = new ApiFootballProvider();
  const adapter = new ApiFootballAdapter();
  provider.configure(config);
  const startedAt = new Date();
  let rawReceived = 0;
  let persisted = 0;
  const categories: Array<{ label: string; providerTeamId: string; received: number }> = [];
  for (const seed of seedTeams) {
    const rows = await provider.getFinishedMatchesByTeam(seed.providerTeamId, 10);
    rawReceived += rows.length;
    categories.push({ ...seed, received: rows.length });
    for (const raw of rows as any[]) {
      const normalized = adapter.normalizeMatch(raw);
      const leagueId = Number(raw?.league?.id);
      const season = Number(raw?.league?.season);
      if (normalized.status !== MatchStatus.FINISHED || normalized.startTime >= startedAt || !Number.isInteger(leagueId) || !Number.isInteger(season)) continue;
      const homeTeamId = await canonicalTeam(raw?.teams?.home);
      const awayTeamId = await canonicalTeam(raw?.teams?.away);
      await prisma.historicalFixtureRaw.upsert({
        where: { provider_fixtureId: { provider: providerName, fixtureId: normalized.id } },
        update: {
          league: normalized.league, leagueId, season, date: normalized.startTime,
          homeTeamRaw: String(raw.teams.home.name), awayTeamRaw: String(raw.teams.away.name), homeTeamId, awayTeamId,
          eventRawJson: raw, lineupRawJson: raw.lineups ?? [], statRawJson: raw.statistics ?? [], oddsRawJson: raw.odds ?? [],
        },
        create: {
          fixtureId: normalized.id, provider: providerName, league: normalized.league, leagueId, season, date: normalized.startTime,
          homeTeamRaw: String(raw.teams.home.name), awayTeamRaw: String(raw.teams.away.name), homeTeamId, awayTeamId,
          eventRawJson: raw, lineupRawJson: raw.lineups ?? [], statRawJson: raw.statistics ?? [], oddsRawJson: raw.odds ?? [],
        },
      });
      persisted += 1;
    }
  }
  const providerRequests = provider.getRequestCount();
  const result = { phase: "7E.2", businessDate, mode: "CANARY", result: persisted >= 10 ? "PASS" : "FAIL", providerRequests, rawReceived, persisted, categories };
  await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "PROVIDER_REQUEST", status: "CONSUMED", budgetLimit: hardBudget, budgetUsed: providerRequests, mode: "CANARY", detailsJson: result } });
  await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "FIXTURE_FETCH", status: "CONSUMED", budgetLimit: 200, budgetUsed: persisted, mode: "CANARY", detailsJson: { rawReceived, uniquePersisted: await prisma.historicalFixtureRaw.count() } } });
  await prisma.syncLog.create({ data: { provider: providerName, providerId: config.id, type: "PHASE7E2_RAW_CAPTURE", syncType: SyncType.MATCH, status: result.result === "PASS" ? SyncStatus.SUCCESS : SyncStatus.FAILED, requestCount: providerRequests, successCount: persisted, failedCount: 0, message: JSON.stringify(result), syncDuration: Date.now() - startedAt.getTime(), recordCount: persisted } });
  console.log(JSON.stringify(result, null, 2));
  if (result.result !== "PASS") process.exitCode = 1;
}

main().catch(async (error) => {
  await prisma.historicalBudgetLedger.create({ data: { businessDate, resource: "PROVIDER_REQUEST", status: "FAILED", budgetLimit: hardBudget, budgetUsed: 0, mode: "CANARY", detailsJson: { error: error instanceof Error ? error.message : String(error) } } }).catch(() => undefined);
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
