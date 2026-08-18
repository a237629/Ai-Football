import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { DecisionTierService } from "../src/modules/phase7a/decision-tier.service";
import { HistoricalTeamIdentityResolver } from "../src/modules/phase7a/historical-team-identity-resolver.service";
import { apiTeamIdFromLogo, normalizeTeamName } from "../src/modules/team-identity/team-name-normalizer";
import { getJingCaiDayRange } from "../src/common/time/jingcai-day";

const prisma = new PrismaClient();
const unique = <T>(values: T[]) => [...new Set(values)];

async function main() {
  const businessDate = process.argv.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? getJingCaiDayRange().jingCaiDate;
  const tiers = new DecisionTierService(prisma as any);
  const identities = new HistoricalTeamIdentityResolver(prisma as any);
  const entries = await prisma.officialMarketEntry.findMany({ where: { businessDate }, include: { match: { include: { homeTeam: true, awayTeam: true } } }, orderBy: { id: "asc" } });
  const matches = [...new Map(entries.flatMap((entry) => entry.match ? [[entry.match.id, entry.match] as const] : [])).values()];
  const teamIds = unique(matches.flatMap((match) => [match.homeTeamId, match.awayTeamId]));
  const decisionTiers = await tiers.latestForMatches(businessDate, matches.map((match) => match.id));
  const pickCounts = { FORMAL: 0, OBSERVATION: 0, DAILY_CANDIDATE: 0, NONE: 0 };
  for (const tier of decisionTiers.values()) pickCounts[tier] += 1;

  const combos = await prisma.comboPlan.findMany({ where: { businessDate, status: { in: ["PUBLISHED", "EXPIRED"] } }, include: { legs: true }, orderBy: { id: "asc" } });
  const comboRows = combos.map((combo) => {
    const legs = combo.legs.map((leg) => ({ matchId: leg.matchId, snapshotTier: leg.decisionTierAtCreation, currentTier: decisionTiers.get(leg.matchId) ?? "NONE" }));
    const expectedTier = tiers.comboTier(legs.map((leg) => leg.currentTier));
    return { comboId: combo.id.toString(), originalTier: combo.originalQualification, currentTier: combo.qualification, expectedTier, legs, valid: expectedTier === combo.qualification && legs.every((leg) => leg.snapshotTier === leg.currentTier) };
  });
  const comboCounts = { FORMAL: comboRows.filter((row) => row.currentTier === "FORMAL").length, OBSERVATION: comboRows.filter((row) => row.currentTier === "OBSERVATION").length, RESEARCH: comboRows.filter((row) => row.currentTier === "RESEARCH").length };
  const challenges = await prisma.challengeDailyPlan.findMany({ where: { businessDate }, include: { comboPlan: true } });
  const challengeRows = challenges.map((plan) => ({ id: plan.id.toString(), comboId: plan.comboPlanId?.toString() ?? null, originalLevel: plan.originalPlanLevel, challengeTier: plan.planLevel, comboTierAtLock: plan.comboTierAtLock, comboTier: plan.comboPlan?.qualification ?? "NONE", sameTier: Boolean(plan.comboPlan) && plan.planLevel === plan.comboPlan?.qualification && plan.comboTierAtLock === plan.comboPlan?.qualification, virtualOnly: true, selectionCorrection: (plan.tierCorrectionJson as any)?.selectionsChanged ?? null }));

  const resolutions = await identities.resolveMany(teamIds);
  const resolved = resolutions.filter((row) => row.status === "RESOLVED");
  const matchIdentity = matches.map((match) => {
    const home = resolutions.find((row) => row.canonicalTeamId === match.homeTeamId)!;
    const away = resolutions.find((row) => row.canonicalTeamId === match.awayTeamId)!;
    return { matchId: match.id, home: home.status, away: away.status, both: home.status === "RESOLVED" && away.status === "RESOLVED", one: (home.status === "RESOLVED") !== (away.status === "RESOLVED") };
  });
  const providerIds = unique((await prisma.teamDataSource.findMany({ where: { teamId: { in: teamIds }, providerName: "API_FOOTBALL", verified: true } })).map((row) => row.externalId));
  const historicalTeamIds = unique((await prisma.historicalFixtureRaw.findMany({ select: { homeTeamId: true, awayTeamId: true } })).flatMap((row) => [row.homeTeamId, row.awayTeamId]));
  const historicalProviderIds = unique((await prisma.teamDataSource.findMany({ where: { teamId: { in: historicalTeamIds }, providerName: "API_FOOTBALL", verified: true } })).map((row) => row.externalId));
  const sample = [];
  let wrongMappings = 0;
  for (const identity of resolved.sort((a, b) => a.canonicalTeamId - b.canonicalTeamId).slice(0, 10)) {
    const [source, count, latest, forms] = await Promise.all([
      prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: "API_FOOTBALL", externalId: identity.providerTeamId! } } }),
      prisma.historicalFixtureRaw.count({ where: { OR: [{ homeTeamId: identity.canonicalTeamId }, { awayTeamId: identity.canonicalTeamId }] } }),
      prisma.historicalFixtureRaw.findFirst({ where: { OR: [{ homeTeamId: identity.canonicalTeamId }, { awayTeamId: identity.canonicalTeamId }] }, orderBy: { date: "desc" }, select: { date: true } }),
      prisma.historicalFormSnapshot.count({ where: { businessDate, teamId: identity.canonicalTeamId } }),
    ]);
    const valid = source?.teamId === identity.canonicalTeamId && count > 0 && Boolean(latest) && forms > 0;
    if (!valid) wrongMappings += 1;
    sample.push({ ...identity, historicalFixtureCount: count, latestFixtureDate: latest?.date.toISOString() ?? null, formSnapshots: forms, valid });
  }

  const levels = await prisma.matchAnalysisDetailSnapshot.findMany({ where: { businessDate, analysisVersion: "analysis-v2" }, orderBy: { createdAt: "desc" } });
  const latestLevels = new Map<number, string>();
  for (const row of levels) if (!latestLevels.has(row.aggregatedMatchId)) latestLevels.set(row.aggregatedMatchId, row.analysisDataLevel);
  const analysisLevels = Object.fromEntries(["BASIC", "PARTIAL", "FULL"].map((level) => [level, [...latestLevels.values()].filter((value) => value === level).length]));

  const assets = await prisma.officialTeamAsset.findMany({ where: { businessDate } });
  const assetMap = new Map(assets.map((asset) => [`${normalizeTeamName(asset.officialName)}::${normalizeTeamName(asset.leagueName)}`, asset]));
  const slots = entries.flatMap((entry) => [{ entry, name: entry.homeTeamName }, { entry, name: entry.awayTeamName }]).map(({ entry, name }) => ({ entry, name, asset: assetMap.get(`${normalizeTeamName(name)}::${normalizeTeamName(entry.leagueName)}`) }));
  const realSlots = slots.filter((slot) => slot.asset?.status === "REAL" && slot.asset.logoUrl);
  const logoSample = [];
  let wrongLogo = 0;
  for (const slot of realSlots.slice(0, 20)) {
    const asset = slot.asset!;
    const source = asset.providerTeamId ? await prisma.teamDataSource.findUnique({ where: { providerName_externalId: { providerName: "API_FOOTBALL", externalId: asset.providerTeamId } } }) : null;
    const exactCachedProviderLogo = apiTeamIdFromLogo(asset.logoUrl) === asset.providerTeamId && asset.source === "MAINTAINED_OFFICIAL_ALIAS";
    const valid = Boolean(asset.canonicalTeamId && asset.providerTeamId && (source?.teamId === asset.canonicalTeamId || exactCachedProviderLogo) && /^https?:\/\//i.test(asset.logoUrl ?? ""));
    if (!valid) wrongLogo += 1;
    logoSample.push({ officialEntryId: slot.entry.id, displayName: slot.name, canonicalTeamId: asset.canonicalTeamId, providerTeamId: asset.providerTeamId, logoUrl: asset.logoUrl, valid });
  }
  const blockers: Record<string, number> = { NO_CANONICAL_IDENTITY: 0, NO_PROVIDER_ID: 0, IDENTITY_CONFLICT: 0, NO_VERIFIED_ALIAS: 0, PROVIDER_ASSET_NOT_FOUND: 0, URL_INVALID: 0, OTHER_VERIFIED_BLOCKER: 0 };
  const missingLogos = slots.filter((slot) => slot.asset?.status !== "REAL" || !slot.asset?.logoUrl).map((slot) => {
    const asset = slot.asset;
    const reason = !asset?.canonicalTeamId ? "NO_CANONICAL_IDENTITY" : !asset.providerTeamId ? "NO_PROVIDER_ID" : asset.blockingReason === "MULTIPLE_IDENTITY_CANDIDATES" ? "IDENTITY_CONFLICT" : asset.blockingReason === "BROKEN_LOGO_URL" ? "URL_INVALID" : !asset.logoUrl ? "PROVIDER_ASSET_NOT_FOUND" : asset.status === "PENDING_RETRY" ? "OTHER_VERIFIED_BLOCKER" : "NO_VERIFIED_ALIAS";
    blockers[reason] += 1;
    return { displayName: slot.name, officialEntryId: slot.entry.id, canonicalTeamId: asset?.canonicalTeamId ?? null, providerTeamId: asset?.providerTeamId ?? null, historicalProviderTeamId: asset?.providerTeamId && historicalProviderIds.includes(asset.providerTeamId) ? asset.providerTeamId : null, league: slot.entry.leagueName, reason };
  });
  const autoExecution = await prisma.observationCombo.count({ where: { businessDate, status: "AUTO_EXECUTION" } });
  const violations = [
    pickCounts.FORMAL === 0 && comboCounts.FORMAL > 0 ? "FORMAL_COMBO_WITHOUT_FORMAL_PICK" : null,
    comboCounts.FORMAL === 0 && challengeRows.some((row) => row.challengeTier === "FORMAL") ? "FORMAL_CHALLENGE_WITHOUT_FORMAL_COMBO" : null,
    ...comboRows.filter((row) => !row.valid).map((row) => `COMBO_TIER:${row.comboId}`),
    ...challengeRows.filter((row) => !row.sameTier).map((row) => `CHALLENGE_TIER:${row.id}`),
  ].filter(Boolean);
  const pass = violations.length === 0 && resolved.length >= 10 && wrongMappings === 0 && analysisLevels.PARTIAL >= 10 && logoSample.length >= 20 && wrongLogo === 0 && autoExecution === 0;
  console.log(JSON.stringify({ status: pass ? "PASS" : "FAIL", businessDate, formalThreshold: { before: "FULL && score>=75 && confidence>=70 && completeness>=75 && risk!=HIGH", after: DecisionTierService.FORMAL_THRESHOLD, unchanged: DecisionTierService.FORMAL_THRESHOLD === "FULL && score>=75 && confidence>=70 && completeness>=75 && risk!=HIGH" }, picks: pickCounts, combos: comboCounts, comboValidation: comboRows, challengeValidation: challengeRows, violations, historicalIdentity: { canonicalTeams: teamIds.length, historicalTeams: historicalTeamIds.length, beforeIntersection: 1, afterIntersection: providerIds.filter((id) => historicalProviderIds.includes(id)).length, resolved: resolved.length, unresolved: resolutions.filter((row) => row.status === "UNRESOLVED").length, conflicts: resolutions.filter((row) => row.status === "CONFLICT").length, matchesBothTeamsResolved: matchIdentity.filter((row) => row.both).length, matchesOneTeamResolved: matchIdentity.filter((row) => row.one).length, matchesUnresolved: matchIdentity.filter((row) => !row.both && !row.one).length, sample, wrongMappings }, historicalForm: { before: { BASIC: 31, PARTIAL: 0, FULL: 0 }, after: analysisLevels }, logos: { teamSlots: slots.length, real: realSlots.length, fallback: slots.length - realSlots.length, coverage: slots.length ? realSlots.length / slots.length : 0, before: { real: 51, fallback: 21 }, newlyRecovered: realSlots.length - 51, blockers, missingLogos, sampleCount: logoSample.length, wrongLogo, sample: logoSample }, autoExecution: autoExecution === 0 ? "OFF" : "ON" }, null, 2));
  if (!pass) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
