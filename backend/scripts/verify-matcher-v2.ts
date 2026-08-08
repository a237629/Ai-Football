import { NestFactory } from "@nestjs/core";
import type { OfficialMarketEntry } from "@prisma/client";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { OfficialMatchService } from "../src/modules/official-match/official-match.service";
import type { OfficialMarketMatchInput, OfficialMarketType } from "../src/modules/official-match/dto/official-market-match.input";
import { TeamIdentityService } from "../src/modules/team-identity/team-identity.service";

const BUSINESS_DATE = process.argv[2] ?? "2026-08-08";

function input(entry: OfficialMarketEntry): OfficialMarketMatchInput {
  return { marketType: entry.marketType as OfficialMarketType, businessDate: entry.businessDate, officialCode: entry.officialCode, leagueName: entry.leagueName, homeTeamName: entry.homeTeamName, awayTeamName: entry.awayTeamName, kickoffTime: entry.kickoffTime.toISOString(), saleStopTime: entry.saleStopTime?.toISOString() ?? null, playTypes: entry.playTypes, source: entry.source, externalFixtureId: entry.externalFixtureId };
}

function sample<T>(rows: T[], count: number, seed: number) {
  const copy = [...rows]; let state = seed >>> 0;
  const random = () => { state = (1664525 * state + 1013904223) >>> 0; return state / 2 ** 32; };
  for (let index = copy.length - 1; index > 0; index--) { const target = Math.floor(random() * (index + 1)); [copy[index], copy[target]] = [copy[target], copy[index]]; }
  return copy.slice(0, count);
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService), official = app.get(OfficialMatchService), identities = app.get(TeamIdentityService);
  try {
    const before = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE }, orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }] });
    const rerun = await official.importMany(before.map(input));
    const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE }, orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }] });
    const officialTeams = [...new Set(entries.flatMap((entry) => [entry.homeTeamName, entry.awayTeamName]))];
    const confirmedTeams: string[] = [];
    for (const team of officialTeams) if ((await identities.verifiedTeamIds(team)).length > 0) confirmedTeams.push(team);

    const rows = [];
    let structuralAuditPassed = 0;
    for (const entry of entries) {
      const match = entry.matchId ? await prisma.match.findUnique({ where: { id: entry.matchId }, include: { homeTeam: true, awayTeam: true, dataSources: { where: { providerName: "API Football" }, select: { externalId: true } } } }) : null;
      const api = match ? { fixtureId: match.dataSources[0]?.externalId ?? null, league: match.league, home: match.homeTeam.name, away: match.awayTeam.name, kickoff: match.matchTimeUTC.toISOString() } : null;
      if (match && entry.matchStatus === "MATCHED") {
        const [home, away] = await Promise.all([identities.compare(entry.homeTeamName, match.homeTeam), identities.compare(entry.awayTeamName, match.awayTeam)]);
        if (home.eligibleForAutoMatch && away.eligibleForAutoMatch && entry.matchConfidence != null && entry.matchConfidence >= 90 && entry.matchedFixtureId === api?.fixtureId && entry.matchedAt && entry.matchReason) structuralAuditPassed++;
      }
      rows.push({ official: { marketType: entry.marketType, code: entry.officialCode, league: entry.leagueName, home: entry.homeTeamName, away: entry.awayTeamName, kickoff: entry.kickoffTime.toISOString() }, api, status: entry.matchStatus, confidence: entry.matchConfidence, matchReason: entry.matchReason, matchedAt: entry.matchedAt?.toISOString() ?? null });
    }

    const unmatched = [];
    for (const row of rows.filter((item) => item.status !== "MATCHED")) {
      const entry = entries.find((item) => item.marketType === row.official.marketType && item.officialCode === row.official.code)!;
      const [homeIds, awayIds] = await Promise.all([identities.verifiedTeamIds(entry.homeTeamName), identities.verifiedTeamIds(entry.awayTeamName)]);
      const candidates = homeIds.length && awayIds.length ? await prisma.match.findMany({ where: { homeTeamId: { in: homeIds }, awayTeamId: { in: awayIds }, matchTimeUTC: { gte: new Date(entry.kickoffTime.getTime() - 12 * 60 * 60 * 1000), lte: new Date(entry.kickoffTime.getTime() + 12 * 60 * 60 * 1000) }, dataSources: { some: { providerName: "API Football" } } }, include: { homeTeam: true, awayTeam: true, dataSources: { where: { providerName: "API Football" } } } }) : [];
      const nearest = candidates.sort((a, b) => Math.abs(a.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) - Math.abs(b.matchTimeUTC.getTime() - entry.kickoffTime.getTime()))[0];
      unmatched.push({ ...row, nearestApiCandidate: nearest ? { fixtureId: nearest.dataSources[0]?.externalId ?? null, league: nearest.league, home: nearest.homeTeam.name, away: nearest.awayTeam.name, kickoff: nearest.matchTimeUTC.toISOString(), deltaMinutes: Math.abs(nearest.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000 } : null, requiredAction: row.matchReason?.startsWith("TIME_MISMATCH") ? "人工确认官方停售时间与真实开赛时间差异；不要扩大自动时间窗" : "补充人工确认" });
    }
    const matched = rows.filter((row) => row.status === "MATCHED");
    const samples = [...sample(matched.filter((row) => row.official.marketType === "JINGCAI"), 10, 20260808), ...sample(matched.filter((row) => row.official.marketType === "BEIDAN"), 20, 20260809)];
    const statuses = await official.status(BUSINESS_DATE);
    const matchedCount = statuses.jingcai.matched + statuses.beidan.matched;
    const ambiguousCount = statuses.jingcai.ambiguous + statuses.beidan.ambiguous;
    const unmatchedCount = statuses.jingcai.unmatched + statuses.beidan.unmatched;
    console.log(JSON.stringify({
      businessDate: BUSINESS_DATE,
      officialTotal: entries.length,
      timeCandidates: entries.length,
      uniqueOfficialTeams: officialTeams.length,
      confirmedTeamIdentities: confirmedTeams.length,
      unknownTeamIdentities: officialTeams.filter((team) => !confirmedTeams.includes(team)),
      aliasRows: await prisma.teamAlias.count(),
      rerun,
      matcher: { jingcai: statuses.jingcai, beidan: statuses.beidan, matched: matchedCount, ambiguous: ambiguousCount, unmatched: unmatchedCount, autoMatchRate: `${(matchedCount / entries.length * 100).toFixed(2)}%` },
      audit: { matchedRowsChecked: matched.length, structuralAuditPassed, structuralAuditRate: `${(structuralAuditPassed / Math.max(1, matched.length) * 100).toFixed(2)}%` },
      samples,
      unmatched,
      ambiguous: rows.filter((row) => row.status === "AMBIGUOUS"),
    }, null, 2));
  } finally { await app.close(); }
}

void main();
