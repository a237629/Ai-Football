import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { LeagueIdentityService } from "../src/modules/team-identity/league-identity.service";
import { apiTeamIdFromLogo } from "../src/modules/team-identity/team-name-normalizer";

const BUSINESS_DATE = process.argv[2] ?? "2026-08-08";
const START = Number(process.argv[3] ?? 0);
const LIMIT = Number(process.argv[4] ?? 154);
const COMPACT = process.argv[5] === "compact";
const TEN_MINUTES = 10 * 60 * 1000;

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const leagues = app.get(LeagueIdentityService);
  try {
    const provider = await prisma.dataProviderConfig.findFirstOrThrow({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
    const allEntries = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE }, orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }] });
    const entries = allEntries.slice(START, START + LIMIT);
    const rows = [];
    for (const entry of entries) {
      const candidates = await prisma.match.findMany({
        where: { matchTimeUTC: { gte: new Date(entry.kickoffTime.getTime() - TEN_MINUTES), lte: new Date(entry.kickoffTime.getTime() + TEN_MINUTES) }, dataSources: { some: { providerName: provider.name } } },
        include: { homeTeam: true, awayTeam: true, dataSources: { where: { providerName: provider.name }, select: { externalId: true } } },
      });
      const leagueCandidates = [];
      for (const candidate of candidates) {
        const league = await leagues.compare(entry.leagueName, candidate.league, candidate.leagueId);
        if (league.matched) leagueCandidates.push({
          fixtureId: candidate.dataSources[0]?.externalId ?? "",
          league: candidate.league,
          leagueId: candidate.leagueId,
          home: candidate.homeTeam.name,
          homeTeamId: apiTeamIdFromLogo(candidate.homeTeam.logoUrl ?? candidate.homeTeam.logo),
          away: candidate.awayTeam.name,
          awayTeamId: apiTeamIdFromLogo(candidate.awayTeam.logoUrl ?? candidate.awayTeam.logo),
          kickoff: candidate.matchTimeUTC.toISOString(),
          deltaMinutes: Math.abs(candidate.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000,
        });
      }
      rows.push({
        marketType: entry.marketType,
        officialCode: entry.officialCode,
        officialLeague: entry.leagueName,
        officialHome: entry.homeTeamName,
        officialAway: entry.awayTeamName,
        officialKickoff: entry.kickoffTime.toISOString(),
        allTimeCandidates: candidates.length,
        leagueCandidates,
      });
    }
    const uniqueLeagueCandidate = rows.filter((row) => row.leagueCandidates.length === 1);
    const ambiguous = rows.filter((row) => row.leagueCandidates.length > 1);
    const noLeagueCandidate = rows.filter((row) => row.leagueCandidates.length === 0);
    if (COMPACT) {
      console.log(`SUMMARY total=${rows.length} unique=${uniqueLeagueCandidate.length} ambiguous=${ambiguous.length} none=${noLeagueCandidate.length}`);
      rows.forEach((row, index) => console.log(`${START + index}\t${row.marketType}\t${row.officialCode}\t${row.officialLeague}\t${row.officialHome} vs ${row.officialAway}\t${row.leagueCandidates.map((candidate) => `${candidate.fixtureId}:${candidate.home}[${candidate.homeTeamId}] vs ${candidate.away}[${candidate.awayTeamId}]@${candidate.deltaMinutes}m`).join(" | ") || "NO_LEAGUE_CANDIDATE"}`));
    } else console.log(JSON.stringify({ summary: { total: rows.length, uniqueLeagueCandidate: uniqueLeagueCandidate.length, ambiguous: ambiguous.length, noLeagueCandidate: noLeagueCandidate.length }, rows }, null, 2));
  } finally { await app.close(); }
}

void main();
