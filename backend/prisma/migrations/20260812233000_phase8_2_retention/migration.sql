CREATE TABLE "daily_ai_report" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "topMatches" JSONB NOT NULL,
  "riskSummary" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "daily_ai_report_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_ai_report_businessDate_key" ON "daily_ai_report"("businessDate");

CREATE TABLE "ai_review" (
  "id" BIGSERIAL NOT NULL,
  "aggregatedMatchId" INTEGER NOT NULL,
  "predictionSnapshot" JSONB NOT NULL,
  "actualResult" JSONB,
  "review" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ai_review_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_review_aggregatedMatchId_key" ON "ai_review"("aggregatedMatchId");
CREATE INDEX "ai_review_createdAt_idx" ON "ai_review"("createdAt");

CREATE TABLE "user_ai_history" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "aggregatedMatchId" INTEGER NOT NULL,
  "action" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_ai_history_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "user_ai_history_userId_action_createdAt_idx" ON "user_ai_history"("userId", "action", "createdAt");
CREATE INDEX "user_ai_history_aggregatedMatchId_createdAt_idx" ON "user_ai_history"("aggregatedMatchId", "createdAt");
ALTER TABLE "user_ai_history" ADD CONSTRAINT "user_ai_history_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "user_quota" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "date" TEXT NOT NULL,
  "analysisCount" INTEGER NOT NULL DEFAULT 0,
  "reviewCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "user_quota_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_quota_userId_date_key" ON "user_quota"("userId", "date");
CREATE INDEX "user_quota_date_idx" ON "user_quota"("date");
ALTER TABLE "user_quota" ADD CONSTRAINT "user_quota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "daily_task" (
  "id" BIGSERIAL NOT NULL,
  "taskType" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "businessDate" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "reward" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3),
  CONSTRAINT "daily_task_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_task_userId_businessDate_taskType_key" ON "daily_task"("userId", "businessDate", "taskType");
CREATE INDEX "daily_task_userId_status_businessDate_idx" ON "daily_task"("userId", "status", "businessDate");
ALTER TABLE "daily_task" ADD CONSTRAINT "daily_task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "notification" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "readStatus" TEXT NOT NULL DEFAULT 'UNREAD',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notification_userId_readStatus_createdAt_idx" ON "notification"("userId", "readStatus", "createdAt");
ALTER TABLE "notification" ADD CONSTRAINT "notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
