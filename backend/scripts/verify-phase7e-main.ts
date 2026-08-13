import { strict as assert } from "node:assert";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { HistoricalFormBackfillService } from "../src/modules/phase7a/historical-form-backfill.service";
import { AnalysisV1Service } from "../src/modules/phase7a/analysis-v1.service";
import { ComboEngineV1Service } from "../src/modules/phase7a/combo-engine-v1.service";
import { TradingLabV1Service } from "../src/modules/phase7a/trading-lab-v1.service";
import { Phase7ReadinessService } from "../src/modules/phase7a/phase7-readiness.service";
import { standingApplicabilityV2 } from "../src/modules/phase7a/feature-applicability-v2";

async function main() {
  process.env.EXTERNAL_SCHEDULERS_DISABLED = "true";
  process.env.TEAM_STANDINGS_CRON_ENABLED = "false";
  process.env.TEAM_AVAILABILITY_CRON_ENABLED = "false";
  process.env.ODDS_PREMATCH_CRON_ENABLED = "false";
  process.env.SPORTTERY_ODDS_CRON_ENABLED = "false";
  const businessDate = process.argv[2] ?? "2026-08-11";

  assert.equal(standingApplicabilityV2({ hasHomeStanding: false, hasAwayStanding: false, schedulerCompleted: true, providerResult: "HTTP_ERROR", competition: "Cup", stage: "Qualification" }).status, "MISSING");
  assert.equal(standingApplicabilityV2({ hasHomeStanding: false, hasAwayStanding: false, schedulerCompleted: true, providerResult: "TEAM_MAPPING_REQUIRED", competition: "Cup", stage: "Qualification" }).status, "MISSING");
  assert.equal(standingApplicabilityV2({ hasHomeStanding: false, hasAwayStanding: false, schedulerCompleted: true, providerResult: "NO_DATA", competition: "Cup", stage: "Qualification" }).status, "NOT_APPLICABLE");
  assert.equal(standingApplicabilityV2({ hasHomeStanding: true, hasAwayStanding: true, schedulerCompleted: true, providerResult: "SUCCESS", competition: "League", stage: null }).status, "AVAILABLE");

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
  try {
    const historical = app.get(HistoricalFormBackfillService);
    const analysis = app.get(AnalysisV1Service);
    const combos = app.get(ComboEngineV1Service);
    const trading = app.get(TradingLabV1Service);
    const readiness = app.get(Phase7ReadinessService);
    const before = await readiness.get(businessDate);
    const dryPlan = await historical.plan(businessDate);
    assert.ok(dryPlan.estimatedRequests <= 20, "Historical Form dry plan exceeds 20 requests");
    const canary = await historical.run(businessDate);
    assert.ok(Number(canary.externalApiRequests ?? 0) <= 20, "Historical Form canary exceeded 20 requests");
    const idempotency: any = await historical.run(businessDate);
    assert.equal(Number(idempotency.createdMatches ?? 0), 0, "Second run created matches");
    assert.equal(Number(idempotency.createdDataSources ?? 0), 0, "Second run created DataSources");
    const generated = await analysis.generate({ businessDate, limit: 10 });
    const combo = await combos.generate({ businessDate, force: true });
    const challenge = await trading.ensurePublicDailyPlan(businessDate);
    const after = await readiness.get(businessDate);
    console.log(JSON.stringify({ businessDate, applicabilityRegression: "PASS", before, dryPlan, canary, idempotency, generated, combo, challenge, after }, null, 2));
  } finally { await app.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
