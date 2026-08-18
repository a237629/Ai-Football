ALTER TABLE "User" ADD COLUMN "cohort" TEXT NOT NULL DEFAULT 'NORMAL';

ALTER TABLE "payment_qr_code" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
UPDATE "payment_qr_code"
SET "isTest" = true
WHERE "imageUrl" LIKE '/canary/%' OR "imageUrl" LIKE '%TEST%';

CREATE TABLE "commercial_analytics_event" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER,
  "event" TEXT NOT NULL,
  "productCode" TEXT,
  "orderId" BIGINT,
  "dedupeKey" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "commercial_analytics_event_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "commercial_analytics_event_dedupeKey_key" ON "commercial_analytics_event"("dedupeKey");
CREATE INDEX "commercial_analytics_event_event_createdAt_idx" ON "commercial_analytics_event"("event", "createdAt");
CREATE INDEX "commercial_analytics_event_userId_event_createdAt_idx" ON "commercial_analytics_event"("userId", "event", "createdAt");
CREATE INDEX "commercial_analytics_event_productCode_event_createdAt_idx" ON "commercial_analytics_event"("productCode", "event", "createdAt");
ALTER TABLE "commercial_analytics_event" ADD CONSTRAINT "commercial_analytics_event_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "commercial_analytics_event" ADD CONSTRAINT "commercial_analytics_event_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
