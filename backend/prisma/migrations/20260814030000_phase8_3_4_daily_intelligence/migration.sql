ALTER TABLE "combo_plan" ADD COLUMN "qualification" TEXT NOT NULL DEFAULT 'FORMAL';
ALTER TABLE "challenge_daily_plan" ADD COLUMN "planLevel" TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE "challenge_daily_plan" ADD COLUMN "snapshotJson" JSONB;

CREATE INDEX "combo_plan_businessDate_qualification_status_idx"
ON "combo_plan"("businessDate", "qualification", "status");
