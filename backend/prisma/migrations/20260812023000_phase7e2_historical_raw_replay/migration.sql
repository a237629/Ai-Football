CREATE TABLE "historical_fixture_raw" (
  "id" BIGSERIAL NOT NULL,
  "fixtureId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "league" TEXT NOT NULL,
  "leagueId" INTEGER NOT NULL,
  "season" INTEGER NOT NULL,
  "date" TIMESTAMPTZ(3) NOT NULL,
  "homeTeamRaw" TEXT NOT NULL,
  "awayTeamRaw" TEXT NOT NULL,
  "homeTeamId" INTEGER NOT NULL,
  "awayTeamId" INTEGER NOT NULL,
  "eventRawJson" JSONB NOT NULL,
  "lineupRawJson" JSONB NOT NULL,
  "statRawJson" JSONB NOT NULL,
  "oddsRawJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "historical_fixture_raw_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "historical_fixture_raw_provider_fixtureId_key" ON "historical_fixture_raw"("provider", "fixtureId");
CREATE INDEX "historical_fixture_raw_leagueId_season_date_idx" ON "historical_fixture_raw"("leagueId", "season", "date");
CREATE INDEX "historical_fixture_raw_homeTeamId_date_idx" ON "historical_fixture_raw"("homeTeamId", "date");
CREATE INDEX "historical_fixture_raw_awayTeamId_date_idx" ON "historical_fixture_raw"("awayTeamId", "date");

CREATE TABLE "historical_form_snapshot" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "teamId" INTEGER NOT NULL,
  "windowSize" INTEGER NOT NULL,
  "matches" INTEGER NOT NULL,
  "won" INTEGER NOT NULL,
  "drawn" INTEGER NOT NULL,
  "lost" INTEGER NOT NULL,
  "goalsFor" INTEGER NOT NULL,
  "goalsAgainst" INTEGER NOT NULL,
  "cleanSheets" INTEGER NOT NULL,
  "scoringMatches" INTEGER NOT NULL,
  "scoringRate" DECIMAL(8,6) NOT NULL,
  "defensiveRate" DECIMAL(8,6) NOT NULL,
  "source" TEXT NOT NULL,
  "replaySource" TEXT NOT NULL,
  "fixtureIdsJson" JSONB NOT NULL,
  "calculatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historical_form_snapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "historical_form_snapshot_businessDate_teamId_windowSize_source_key" ON "historical_form_snapshot"("businessDate", "teamId", "windowSize", "source");
CREATE INDEX "historical_form_snapshot_businessDate_source_idx" ON "historical_form_snapshot"("businessDate", "source");

CREATE TABLE "historical_budget_ledger" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "budgetLimit" INTEGER NOT NULL,
  "budgetUsed" INTEGER NOT NULL,
  "mode" TEXT NOT NULL,
  "detailsJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historical_budget_ledger_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "historical_budget_ledger_businessDate_resource_status_idx" ON "historical_budget_ledger"("businessDate", "resource", "status");

CREATE TABLE "historical_combo_evaluation" (
  "id" BIGSERIAL NOT NULL,
  "comboId" TEXT NOT NULL,
  "businessDate" TEXT NOT NULL,
  "fixturesJson" JSONB NOT NULL,
  "historicalScore" DECIMAL(8,4) NOT NULL,
  "confidence" INTEGER NOT NULL,
  "riskLevel" TEXT NOT NULL,
  "budgetUsed" INTEGER NOT NULL,
  "source" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "detailsJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historical_combo_evaluation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "historical_combo_evaluation_comboId_businessDate_key" ON "historical_combo_evaluation"("comboId", "businessDate");
CREATE INDEX "historical_combo_evaluation_businessDate_mode_idx" ON "historical_combo_evaluation"("businessDate", "mode");

CREATE TABLE "observation_combo" (
  "id" BIGSERIAL NOT NULL,
  "comboId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "businessDate" TEXT NOT NULL,
  "selection" JSONB NOT NULL,
  "modelVersion" TEXT NOT NULL,
  "historicalVersion" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OBSERVING',
  CONSTRAINT "observation_combo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "observation_combo_comboId_businessDate_key" ON "observation_combo"("comboId", "businessDate");
CREATE INDEX "observation_combo_businessDate_status_idx" ON "observation_combo"("businessDate", "status");
