CREATE TABLE "official_market_snapshot" (
    "id" SERIAL NOT NULL,
    "marketType" TEXT NOT NULL,
    "businessDate" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rawPayload" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    CONSTRAINT "official_market_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "official_market_snapshot_hash_key" ON "official_market_snapshot"("hash");
CREATE INDEX "official_market_snapshot_marketType_businessDate_fetchedAt_idx" ON "official_market_snapshot"("marketType", "businessDate", "fetchedAt");
