CREATE TABLE "membership" (
  "id" SERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "plan" TEXT NOT NULL DEFAULT 'FREE',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "expireAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "membership_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "membership_userId_key" ON "membership"("userId");
CREATE INDEX "membership_plan_status_expireAt_idx" ON "membership"("plan", "status", "expireAt");
ALTER TABLE "membership" ADD CONSTRAINT "membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "membership" ("userId", "plan", "status", "expireAt", "updatedAt") SELECT "id", CASE WHEN "membershipTier" IN ('PRO','PRO_PLUS') THEN 'PRO' ELSE 'FREE' END, CASE WHEN "membershipExpiresAt" IS NOT NULL AND "membershipExpiresAt" < CURRENT_TIMESTAMP THEN 'EXPIRED' ELSE 'ACTIVE' END, "membershipExpiresAt", CURRENT_TIMESTAMP FROM "User" ON CONFLICT ("userId") DO NOTHING;

CREATE TABLE "user_event" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER,
  "eventType" TEXT NOT NULL,
  "targetId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "user_event_eventType_targetId_createdAt_idx" ON "user_event"("eventType", "targetId", "createdAt");
CREATE INDEX "user_event_userId_eventType_createdAt_idx" ON "user_event"("userId", "eventType", "createdAt");
ALTER TABLE "user_event" ADD CONSTRAINT "user_event_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
