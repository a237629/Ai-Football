import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { getJingCaiDayRange } from "../src/common/time/jingcai-day";

loadEnv({ path: resolve(__dirname, "../.env"), quiet: true });
const prisma = new PrismaClient();
const targets: Record<string, string[]> = {
  "RFC列日": ["rfc liege", "rfc liège", "liege", "liège"],
  "布瑞恩斯": ["sk beveren", "beveren", "beerschot va", "bryne", "briens", "brienne"],
  "帕丘卡": ["cf pachuca", "pachuca"],
};
const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, "");

async function main() {
  const businessDate = process.argv.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? getJingCaiDayRange().jingCaiDate;
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate }, orderBy: { kickoffTime: "asc" } });
  const allTeams = await prisma.team.findMany({ include: { aliases: true, providerSources: true } });
  const metricsRows = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: { in: ["analysis-v2", "analysis-v3"] } }, orderBy: { createdAt: "desc" } });
  const trace = [...new Set(entries.map((row) => row.matchId).filter((id): id is number => id != null))].map((matchId) => {
    const official = entries.find((row) => row.matchId === matchId)!;
    const v2 = metricsRows.find((row) => row.aggregatedMatchId === matchId && row.analysisVersion === "analysis-v2");
    const v3 = metricsRows.find((row) => row.aggregatedMatchId === matchId && row.analysisVersion === "analysis-v3");
    const grade = (v3?.scoreSnapshot as any)?.decision?.grade;
    const decisionTier = grade === "A" ? "FORMAL" : grade === "B" ? "OBSERVATION" : grade === "C" ? "DAILY_CANDIDATE" : "NONE";
    return { matchId, visible: true, v2: Boolean(v2), v3: Boolean(v3), decisionTier, dailyPipelineIncluded: true, scannedIncluded: decisionTier !== "NONE", exclusionReason: decisionTier === "NONE" ? (v3 ? "V3_DECISION_GRADE_MISSING" : "V3_SNAPSHOT_MISSING") : null };
  });
  const identity = [];
  for (const [officialName, tokens] of Object.entries(targets)) {
    const entry = entries.find((row) => row.homeTeamName === officialName || row.awayTeamName === officialName);
    if (!entry) { identity.push({ officialName, status: "NOT_PRESENT_ON_BUSINESS_DATE" }); continue; }
    const kickoff = entry.kickoffTime;
    const nearby = await prisma.match.findMany({
      where: { matchTimeUTC: { gte: new Date(kickoff.getTime() - 6 * 3600000), lte: new Date(kickoff.getTime() + 6 * 3600000) } },
      include: { homeTeam: { include: { providerSources: true } }, awayTeam: { include: { providerSources: true } }, dataSources: true },
      orderBy: { matchTimeUTC: "asc" }, take: 50,
    });
    const candidates = allTeams.filter((team) => {
      const names = [team.name, ...team.aliases.map((row) => row.alias)];
      return names.some((name) => tokens.some((token) => normalize(name) === normalize(token)));
    }).map((team) => ({ canonicalTeamId: team.id, name: team.name, aliases: team.aliases.map((row) => ({ alias: row.alias, language: row.language, verified: row.verified, confidence: row.confidence })), providerIds: team.providerSources.map((row) => ({ provider: row.providerName, id: row.externalId, verified: row.verified, evidence: row.evidence })) }));
    const providerFixtures = nearby.filter((match) => candidates.some((candidate) => candidate.canonicalTeamId === match.homeTeamId || candidate.canonicalTeamId === match.awayTeamId)).map((match) => ({ matchId: match.id, league: match.league, kickoff: match.matchTimeUTC, home: match.homeTeam.name, away: match.awayTeam.name, providerFixtureIds: match.dataSources.map((row) => ({ provider: row.providerName, id: row.externalId })) }));
    const asset = await prisma.officialTeamAsset.findFirst({ where: { businessDate, officialName, leagueName: entry.leagueName } });
    identity.push({ officialName, status: candidates.length === 1 && providerFixtures.length === 1 ? "STRONG_EXACT_EVIDENCE_REQUIRES_MANUAL_REVIEW" : "VERIFIED_UNRESOLVED", officialEntry: { id: entry.id, officialCode: entry.officialCode, league: entry.leagueName, kickoff, side: entry.homeTeamName === officialName ? "HOME" : "AWAY", opponent: entry.homeTeamName === officialName ? entry.awayTeamName : entry.homeTeamName, matchStatus: entry.matchStatus, matchReason: entry.matchReason }, asset: asset ? { status: asset.status, reason: asset.blockingReason, source: asset.source } : null, translationsAndCanonicalCandidates: candidates, providerFixtureCandidates: providerFixtures });
  }
  console.log(JSON.stringify({ businessDate, scanTrace: trace, identity }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
