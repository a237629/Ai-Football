CREATE TYPE "SyncType" AS ENUM ('MATCH', 'LIVE', 'ODDS', 'TEAM', 'LOGO');
CREATE TYPE "SyncStatus" AS ENUM ('SUCCESS', 'FAILED', 'LIMIT_REACHED');

ALTER TABLE "Match" ADD COLUMN "statusDetail" TEXT;
ALTER TABLE "SyncLog" ADD COLUMN "syncType" "SyncType" NOT NULL DEFAULT 'MATCH';
ALTER TABLE "SyncLog" ADD COLUMN "requestCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncLog" ADD COLUMN "successCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncLog" ADD COLUMN "failedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncLog" ADD COLUMN "apiRemaining" INTEGER;
ALTER TABLE "SyncLog" ALTER COLUMN "status" TYPE "SyncStatus" USING "status"::"SyncStatus";

CREATE INDEX "SyncLog_syncType_createdAt_idx" ON "SyncLog"("syncType", "createdAt");
