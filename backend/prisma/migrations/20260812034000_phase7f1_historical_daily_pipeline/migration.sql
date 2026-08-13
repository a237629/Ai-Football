CREATE TABLE "historical_pipeline_run" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "phase" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "errorMessage" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historical_pipeline_run_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "historical_pipeline_run_businessDate_phase_createdAt_idx" ON "historical_pipeline_run"("businessDate", "phase", "createdAt");
CREATE INDEX "historical_pipeline_run_status_createdAt_idx" ON "historical_pipeline_run"("status", "createdAt");

CREATE TABLE "historical_pipeline_step" (
  "id" BIGSERIAL NOT NULL,
  "pipelineRunId" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "durationMs" INTEGER,
  "errorMessage" TEXT,
  "resultJson" JSONB,
  CONSTRAINT "historical_pipeline_step_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "historical_pipeline_step_pipelineRunId_name_key" ON "historical_pipeline_step"("pipelineRunId", "name");
CREATE INDEX "historical_pipeline_step_pipelineRunId_status_idx" ON "historical_pipeline_step"("pipelineRunId", "status");
ALTER TABLE "historical_pipeline_step" ADD CONSTRAINT "historical_pipeline_step_pipelineRunId_fkey" FOREIGN KEY ("pipelineRunId") REFERENCES "historical_pipeline_run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "replay_validation_result" (
  "id" BIGSERIAL NOT NULL,
  "pipelineRunId" BIGINT NOT NULL,
  "fixturesLoaded" INTEGER NOT NULL,
  "teamsResolved" INTEGER NOT NULL,
  "formSnapshots" INTEGER NOT NULL,
  "providerRequests" INTEGER NOT NULL,
  "source" TEXT NOT NULL,
  "success" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "replay_validation_result_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "replay_validation_result_pipelineRunId_key" ON "replay_validation_result"("pipelineRunId");
CREATE INDEX "replay_validation_result_success_createdAt_idx" ON "replay_validation_result"("success", "createdAt");
ALTER TABLE "replay_validation_result" ADD CONSTRAINT "replay_validation_result_pipelineRunId_fkey" FOREIGN KEY ("pipelineRunId") REFERENCES "historical_pipeline_run"("id") ON DELETE CASCADE ON UPDATE CASCADE;
