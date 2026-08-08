import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { MatchStatusMapper } from "../src/modules/data-provider/status/match-status.mapper";

const prisma = new PrismaClient();
const businessDate = process.argv[2] ?? "2026-08-08";

async function main() {
  const config = await prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
  const apiKey = config?.apiKey || process.env.API_FOOTBALL_KEY;
  const baseUrl = config?.apiBaseUrl || process.env.API_FOOTBALL_BASE_URL || "https://v3.football.api-sports.io";
  if (!apiKey) throw new Error("API-Football key unavailable");
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, select: { matchId: true } });
  const officialIds = [...new Set(entries.map((entry) => entry.matchId).filter((id): id is number => id != null))];
  const matches = await prisma.match.findMany({
    where: { id: { in: officialIds }, status: "FINISHED", lastLiveSyncAt: { not: null } },
    include: { dataSources: true }, orderBy: { lastLiveSyncAt: "desc" }, take: 5,
  });
  const dates = [...new Set(matches.map((match) => new Date(match.matchTimeUTC.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)))];
  const apiRows: any[] = [];
  let apiRemaining: number | null = null;
  for (const date of dates) {
    const url = new URL("/fixtures", baseUrl); url.searchParams.set("date", date); url.searchParams.set("timezone", "Asia/Shanghai");
    const response = await fetch(url, { headers: { "x-apisports-key": apiKey } });
    apiRemaining = Number(response.headers.get("x-ratelimit-requests-remaining") ?? NaN) || apiRemaining;
    const payload = await response.json() as { response?: any[]; errors?: unknown };
    if (!response.ok || (payload.errors && Object.keys(payload.errors as object).length)) throw new Error(`API verification failed: ${JSON.stringify(payload.errors)}`);
    apiRows.push(...(payload.response ?? []));
  }
  const apiById = new Map(apiRows.map((row) => [String(row.fixture?.id), row]));
  const history = await fetch(`http://localhost:3001/matches/history?date=${businessDate}`).then((response) => response.json()) as { data: Array<{ matchId: number; status: string; statusDisplay: string }> };
  const historyById = new Map(history.data.map((item) => [item.matchId, item]));
  const comparisons = matches.map((match) => {
    const fixtureId = match.dataSources.find((source) => source.providerName !== "mock")?.externalId ?? "";
    const api = apiById.get(fixtureId);
    const apiCode = String(api?.fixture?.status?.short ?? "MISSING");
    return { matchId: match.id, fixtureId, apiStatus: apiCode, mappedApiStatus: MatchStatusMapper.map(apiCode).status, databaseStatus: match.status, databaseDetail: match.statusDetail, frontendStatus: historyById.get(match.id)?.status ?? "MISSING", frontendDisplay: historyById.get(match.id)?.statusDisplay ?? "MISSING", consistent: MatchStatusMapper.map(apiCode).status === match.status && historyById.get(match.id)?.status === "FINISHED" };
  });
  console.log(JSON.stringify({ businessDate, apiRequests: dates.length, apiRemaining, statusMapping: ["TBD", "NS", "1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "FT", "AET", "PEN", "PST", "CANC", "ABD", "AWD", "WO", "LIVE"].map((code) => ({ code, ...MatchStatusMapper.map(code) })), comparisons }, null, 2));
}

main().finally(() => prisma.$disconnect());
