import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaService } from '../src/prisma/prisma.service';
import { MatchTimeService } from '../src/modules/match-time/match-time.service';
import { OddsBudgetGuard } from '../src/modules/odds-v2/odds-budget-guard.service';
import { OddsPreMatchRequestPlanner } from '../src/modules/odds-v2/odds-prematch-request-planner.service';
import { ApiFootballPreMatchOddsClient } from '../src/modules/odds-v2/api-football-prematch-odds.client';
import {
  ApiFootballPreMatchOddsAdapterV2,
  type ApiFootballPreMatchOddsRaw,
} from '../src/modules/odds-v2/adapters/api-football-prematch-odds.adapter-v2';
import { OddsPreMatchWorkerService } from '../src/modules/odds-v2/odds-prematch-worker.service';
import { BookmakerOddsQueryService } from '../src/modules/odds-v2/bookmaker-odds-query.service';

function loadEnv(): void {
  const text = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    if (process.env[key] !== undefined) continue;
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function comparableSelections(values: any[]) {
  return values
    .map((value) => ({
      selectionKey: value.selectionKey,
      odds: Number(value.odds),
      handicap: value.handicap ?? null,
    }))
    .sort((a, b) => a.selectionKey.localeCompare(b.selectionKey));
}

async function main(): Promise<void> {
  loadEnv();
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    if (!process.env.API_FOOTBALL_KEY) throw new Error('API_FOOTBALL_KEY is not configured');
    const budget = new OddsBudgetGuard(prisma);
    const currentQuota = await budget.current();
    const remainingRatio = currentQuota.dailyLimit > 0 ? currentQuota.dailyRemaining / currentQuota.dailyLimit : 0;
    const quota = { ...currentQuota, remainingRatio };
    if (currentQuota.freshness !== 'CURRENT') {
      console.log(JSON.stringify({ status: 'QUOTA_REFRESH_REQUIRED', quota, externalRequests: 0 }, null, 2));
      return;
    }
    if (remainingRatio < 0.1) {
      console.log(JSON.stringify({ status: 'QUOTA_TOO_LOW_FOR_CANARY', quota, externalRequests: 0 }, null, 2));
      return;
    }

    const time = new MatchTimeService();
    const planner = new OddsPreMatchRequestPlanner(prisma, time, budget);
    const adapter = new ApiFootballPreMatchOddsAdapterV2();
    const client = new ApiFootballPreMatchOddsClient(budget);
    const worker = new OddsPreMatchWorkerService(prisma, planner, budget, client, adapter, time);
    const query = new BookmakerOddsQueryService(prisma);
    const businessDate = process.argv[2] ?? time.getRange().jingCaiDate;

    const captured = new Map<string, ApiFootballPreMatchOddsRaw[]>();
    const countsBefore = {
      bookmakers: await prisma.bookmakerV2.count(),
      snapshots: await prisma.oddsSnapshotV2.count(),
      selections: await prisma.oddsSelectionV2.count(),
      latest: await prisma.oddsLatestV2.count(),
      cursors: await prisma.oddsSyncCursorV2.count(),
    };
    const originalFetch = client.fetchFixture.bind(client);
    (client as any).fetchFixture = async (...args: Parameters<typeof client.fetchFixture>) => {
      const result = await originalFetch(...args);
      const fixtureId = String(args[0]);
      captured.set(fixtureId, [...(captured.get(fixtureId) ?? []), ...result.rows]);
      return result;
    };

    const initialPlan = await planner.planForExecution({ businessDate });
    if (!initialPlan.planned.length) {
      console.log(JSON.stringify({ status: 'NO_PLANNER_APPROVED_FIXTURE', businessDate, quota, planner: initialPlan, externalRequests: 0 }, null, 2));
      return;
    }

    const selectedPlanItems: any[] = [];
    const first = initialPlan.planned[0];
    selectedPlanItems.push(first);
    const firstResult = await worker.execute({ businessDate, planItemIds: [first.planItemId] });
    const firstPassed = firstResult.status === 'SUCCESS' && firstResult.results?.[0]?.status === 'COMMITTED';
    const quotaAfterFirst = await budget.current();
    const ratioAfterFirst = quotaAfterFirst.dailyLimit > 0 ? quotaAfterFirst.dailyRemaining / quotaAfterFirst.dailyLimit : 0;
    const workerRuns: any[] = [firstResult];

    if (firstPassed && ratioAfterFirst >= 0.2) {
      const nextPlan = await planner.planForExecution({ businessDate });
      const additional = nextPlan.planned.filter((item) => item.fixtureId !== first.fixtureId).slice(0, 4);
      if (additional.length) {
        selectedPlanItems.push(...additional);
        workerRuns.push(await worker.execute({ businessDate, planItemIds: additional.map((item) => item.planItemId) }));
      }
    }

    const planByFixture = new Map(selectedPlanItems.map((item) => [item.fixtureId, item]));
    const expectedSnapshots = [...captured.entries()].flatMap(([fixtureId, rows]) => {
      const planItem = planByFixture.get(fixtureId);
      if (!planItem) return [];
      return rows.flatMap((raw) => adapter.adapt(raw, planItem.matchId, new Date().toISOString()));
    });
    const bookmakerPriority = new Map(['BET365', 'PINNACLE', 'SBO', 'BETFAIR'].map((name, index) => [name, index]));
    const marketPriority = new Map(['MATCH_WINNER', 'ASIAN_HANDICAP', 'OVER_UNDER'].map((name, index) => [name, index]));
    expectedSnapshots.sort((a, b) =>
      (bookmakerPriority.get(a.bookmaker!.normalizedName) ?? 99) - (bookmakerPriority.get(b.bookmaker!.normalizedName) ?? 99) ||
      (marketPriority.get(a.marketKey) ?? 99) - (marketPriority.get(b.marketKey) ?? 99) ||
      a.lineKey.localeCompare(b.lineKey),
    );

    const comparisonGroups: any[] = [];
    for (const expected of expectedSnapshots) {
      if (comparisonGroups.length >= 12) break;
      const identityHash = sha256(expected.identityKey);
      const latest = await prisma.oddsLatestV2.findUnique({
        where: { identityHash },
        include: { snapshot: { include: { bookmaker: true, selections: true } } },
      });
      if (!latest) continue;
      const apiDto = await query.latest(expected.matchId!, {});
      const dto = apiDto.snapshots.find((item: any) => item.snapshotId === latest.snapshot.id.toString());
      const expectedSelections = comparableSelections(expected.selections);
      const databaseSelections = comparableSelections(latest.snapshot.selections);
      const dtoSelections = comparableSelections(dto?.selections ?? []);
      const fields = {
        bookmaker: latest.snapshot.bookmaker?.externalBookmakerId === expected.bookmaker?.externalBookmakerId && latest.snapshot.bookmaker?.name === expected.bookmaker?.name,
        market: latest.snapshot.marketKey === expected.marketKey,
        lineKey: latest.snapshot.lineKey === expected.lineKey,
        selections: JSON.stringify(databaseSelections) === JSON.stringify(expectedSelections),
        sourceUpdatedAt: (latest.snapshot.sourceUpdatedAt?.toISOString() ?? null) === expected.sourceUpdatedAt,
        latest: latest.snapshotId === latest.snapshot.id,
        apiDto: Boolean(dto) && JSON.stringify(dtoSelections) === JSON.stringify(expectedSelections),
      };
      comparisonGroups.push({
        fixtureId: expected.fixtureId,
        matchId: expected.matchId,
        bookmakerId: expected.bookmaker?.externalBookmakerId,
        bookmakerName: expected.bookmaker?.name,
        market: expected.marketKey,
        lineKey: expected.lineKey,
        rawSelections: expectedSelections,
        databaseSelections,
        sourceUpdatedAt: expected.sourceUpdatedAt,
        snapshotId: latest.snapshot.id.toString(),
        fields,
        pass: Object.values(fields).every(Boolean),
      });
    }

    const cursors = await prisma.oddsSyncCursorV2.findMany({
      where: { provider: 'API_FOOTBALL', phase: 'PRE_MATCH', fixtureId: { in: [...captured.keys()] } },
      orderBy: { fixtureId: 'asc' },
    });
    const cursorChecks = cursors.map((cursor) => ({
      fixtureId: cursor.fixtureId,
      lastSuccessfulAt: cursor.lastSuccessfulAt?.toISOString() ?? null,
      lastSourceUpdatedAt: cursor.lastSourceUpdatedAt?.toISOString() ?? null,
      lastResult: cursor.lastResult,
      pass: Boolean(cursor.lastSuccessfulAt) && Boolean(cursor.lastResult?.includes('NODE_COMMITTED')),
    }));
    const asianChecks = comparisonGroups.filter((item) => item.market === 'ASIAN_HANDICAP').map((item) => ({
      fixtureId: item.fixtureId,
      bookmakerName: item.bookmakerName,
      lineKey: item.lineKey,
      homeHandicap: item.rawSelections.find((selection: any) => selection.selectionKey === 'HOME')?.handicap ?? null,
      awayHandicap: item.rawSelections.find((selection: any) => selection.selectionKey === 'AWAY')?.handicap ?? null,
      pass: item.fields.lineKey && item.fields.selections,
    }));
    const overUnderLines = [...new Set(expectedSnapshots.filter((item) => item.marketKey === 'OVER_UNDER').map((item) => `${item.bookmaker!.externalBookmakerId}:${item.lineKey}`))];
    const latestIds = new Set(comparisonGroups.map((item) => item.snapshotId));
    const historyCounts = await Promise.all([...latestIds].map(async (snapshotId) => {
      const snapshot = await prisma.oddsSnapshotV2.findUnique({ where: { id: BigInt(snapshotId) } });
      if (!snapshot) return null;
      return { identityHash: snapshot.identityHash, count: await prisma.oddsSnapshotV2.count({ where: { identityHash: snapshot.identityHash } }) };
    }));
    const countsAfter = {
      bookmakers: await prisma.bookmakerV2.count(),
      snapshots: await prisma.oddsSnapshotV2.count(),
      selections: await prisma.oddsSelectionV2.count(),
      latest: await prisma.oddsLatestV2.count(),
      cursors: await prisma.oddsSyncCursorV2.count(),
    };
    const rawMarketSamples = [...captured.entries()].flatMap(([fixtureId, rows]) => rows.flatMap((row) =>
      (row.bookmakers ?? []).filter((bookmaker) => ['BET365', 'PINNACLE', 'SBO', 'BETFAIR'].includes(String(bookmaker.name ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''))).flatMap((bookmaker) =>
        (bookmaker.bets ?? []).filter((bet) => /^(Match Winner|Fulltime Result|1x2|Asian Handicap|Goals Over\/Under|Over\/Under Line)$/i.test(String(bet.name ?? ''))).map((bet) => ({
          fixtureId, bookmakerId: bookmaker.id, bookmakerName: bookmaker.name,
          sourceUpdatedAt: bookmaker.update ?? row.update ?? null,
          marketId: bet.id, marketName: bet.name,
          values: (bet.values ?? []).map((value) => ({ value: value.value, odd: value.odd, handicap: value.handicap, main: value.main })),
        })),
      ),
    )).slice(0, 30);

    const allWorkerCommitted = workerRuns.every((run) => run.status === 'SUCCESS' && run.results.every((result: any) => ['COMMITTED', 'REQUEST_SUCCESS_NO_ODDS'].includes(result.status)));
    const pass = firstPassed && allWorkerCommitted && comparisonGroups.length >= 5 && comparisonGroups.slice(0, 5).every((item) => item.pass) && cursorChecks.length > 0 && cursorChecks.every((item) => item.pass);
    console.log(JSON.stringify({
      status: pass ? 'PREMATCH_WORKER_CANARY_PASS' : 'PREMATCH_WORKER_CANARY_NOT_APPROVED',
      businessDate,
      quotaBefore: quota,
      firstCanaryPassed: firstPassed,
      quotaAfterFirst,
      ratioAfterFirst,
      canaryFixtures: selectedPlanItems.map((item) => ({ planItemId: item.planItemId, fixtureId: item.fixtureId, matchId: item.matchId, dueNode: item.dueNode })),
      workerRuns,
      rawRows: [...captured.entries()].map(([fixtureId, rows]) => ({ fixtureId, rows: rows.length })),
      rawMarketSamples,
      countsBefore,
      countsAfter,
      countDeltas: Object.fromEntries(Object.keys(countsAfter).map((key) => [key, (countsAfter as any)[key] - (countsBefore as any)[key]])),
      expectedSnapshotCount: expectedSnapshots.length,
      comparisonGroups,
      asianChecks,
      overUnderLines,
      overUnderDistinctLineCount: overUnderLines.length,
      cursorChecks,
      historyCounts,
      singleHistoryUiExpected: historyCounts.some((item) => item?.count === 1) ? '首次采集 · 历史数据不足' : null,
      totalCanaryMatches: selectedPlanItems.length,
      externalOddsRequests: workerRuns.reduce((sum, run) => sum + Number(run.actualRequestCost ?? 0), 0),
      pass,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
