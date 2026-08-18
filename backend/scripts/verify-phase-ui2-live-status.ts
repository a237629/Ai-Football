import { strict as assert } from "node:assert";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { SyncLiveMatchService } from "../src/modules/data-provider/services/sync-live-match.service";
import { OfficialMatchListService } from "../src/modules/match/official-match-list.service";
import { PrismaService } from "../src/prisma/prisma.service";

async function main() {
  process.env.DISABLE_EXTERNAL_SCHEDULERS = "true";
  process.env.LIVE_STATUS_V2_CRON_ENABLED = "false";
  process.env.SPORTTERY_ODDS_CRON_ENABLED = "false";
  process.env.ODDS_PREMATCH_CRON_ENABLED = "false";
  process.env.TEAM_STANDINGS_CRON_ENABLED = "false";
  process.env.TEAM_AVAILABILITY_CRON_ENABLED = "false";
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
  try {
    const sync = app.get(SyncLiveMatchService);
    const official = app.get(OfficialMatchListService);
    const prisma = app.get(PrismaService);
    const externalBefore = await prisma.syncLog.aggregate({ where: { type: "LIVE_STATUS_V2" }, _sum: { requestCount: true } });
    const canary = process.argv.includes("--sync") ? await sync.syncMatch(3015) : { status: "AUDIT_ONLY", externalRequests: 0 };
    const response = await official.activeResponse("all", "2026-08-11");
    const activeStarted = response.data.find((item) => item.matchId === 3015);
    const persistedStarted = await prisma.match.findUnique({
      where: { id: 3015 },
      select: {
        id: true,
        status: true,
        statusDetail: true,
        minute: true,
        homeScore: true,
        awayScore: true,
        lastLiveSyncAt: true,
        dataSources: {
          select: { externalId: true },
          take: 1,
        },
      },
    });
    const started = activeStarted ?? (persistedStarted && {
      matchId: persistedStarted.id,
      fixtureId: persistedStarted.dataSources[0]?.externalId ?? null,
      status: persistedStarted.status,
      statusDetail: persistedStarted.statusDetail,
      statusDisplay: persistedStarted.status,
      minute: persistedStarted.minute,
      score: { home: persistedStarted.homeScore, away: persistedStarted.awayScore },
      lastLiveSyncAt: persistedStarted.lastLiveSyncAt,
      lifecycleLocation: "HISTORY_AFTER_FINISH",
    });
    const future = response.data.find((item) => item.status === "SCHEDULED" && new Date(item.kickoffTimeUtc).getTime() > Date.now());
    assert.ok(started, "Gangwon fixture missing from active and persisted match data");
    assert.notEqual(started.statusDisplay, "SCHEDULED", "started match must not display 未开始");
    assert.ok(["LIVE", "HALFTIME", "FINISHED", "STATUS_STALE_AFTER_KICKOFF", "STATUS_PENDING", "DATA_DELAYED", "CACHE"].includes(started.statusDisplay));
    assert.ok(future, "future scheduled canary missing");
    assert.equal(future.statusDisplay, "SCHEDULED");
    const externalAfter = await prisma.syncLog.aggregate({ where: { type: "LIVE_STATUS_V2" }, _sum: { requestCount: true } });
    console.log(JSON.stringify({ status: "PASS", canary, started, future: { matchId: future.matchId, fixtureId: future.fixtureId, kickoffTimeUtc: future.kickoffTimeUtc, status: future.status, statusDisplay: future.statusDisplay }, externalRequestCost: (externalAfter._sum.requestCount ?? 0) - (externalBefore._sum.requestCount ?? 0) }, null, 2));
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
