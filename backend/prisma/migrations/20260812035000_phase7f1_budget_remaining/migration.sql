ALTER TABLE "historical_budget_ledger" ADD COLUMN "remaining" INTEGER NOT NULL DEFAULT 0;
UPDATE "historical_budget_ledger" SET "remaining" = GREATEST(0, "budgetLimit" - "budgetUsed");
