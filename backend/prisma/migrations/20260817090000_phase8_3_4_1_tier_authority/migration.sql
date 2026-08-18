ALTER TABLE "combo_plan"
  ADD COLUMN "originalQualification" TEXT,
  ADD COLUMN "tierAuditJson" JSONB;

ALTER TABLE "combo_leg"
  ADD COLUMN "decisionTierAtCreation" TEXT NOT NULL DEFAULT 'NONE';

ALTER TABLE "challenge_daily_plan"
  ADD COLUMN "originalPlanLevel" TEXT,
  ADD COLUMN "comboTierAtLock" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "tierCorrectionJson" JSONB;

CREATE INDEX "combo_leg_decisionTierAtCreation_idx" ON "combo_leg"("decisionTierAtCreation");
CREATE INDEX "challenge_daily_plan_comboTierAtLock_idx" ON "challenge_daily_plan"("comboTierAtLock");
