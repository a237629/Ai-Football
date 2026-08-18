ALTER TABLE "subscription"
  ADD COLUMN "orderId" BIGINT,
  ADD COLUMN "lastOrderId" BIGINT,
  ADD COLUMN "currentPeriodStart" TIMESTAMPTZ(3),
  ADD COLUMN "currentPeriodEnd" TIMESTAMPTZ(3),
  ADD COLUMN "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
  ADD COLUMN "sourcePaymentProvider" TEXT NOT NULL DEFAULT 'SANDBOX';

UPDATE "subscription"
SET "currentPeriodStart" = "startsAt", "currentPeriodEnd" = "endsAt";

ALTER TABLE "subscription"
  ALTER COLUMN "currentPeriodStart" SET NOT NULL,
  ALTER COLUMN "currentPeriodEnd" SET NOT NULL;

DROP INDEX IF EXISTS "subscription_userId_status_endsAt_idx";
CREATE INDEX "subscription_userId_status_currentPeriodEnd_idx"
  ON "subscription"("userId", "status", "currentPeriodEnd");

ALTER TABLE "subscription_order"
  ALTER COLUMN "status" SET DEFAULT 'CREATED',
  ADD COLUMN "commercialAction" TEXT NOT NULL DEFAULT 'PURCHASE',
  ADD COLUMN "expiresAt" TIMESTAMPTZ(3),
  ADD COLUMN "refundedAt" TIMESTAMPTZ(3),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

UPDATE "subscription_order" SET "status" = 'PENDING_PAYMENT' WHERE "status" = 'PENDING';

DROP INDEX IF EXISTS "payment_event_eventId_key";
ALTER TABLE "payment_event"
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'SANDBOX',
  ADD COLUMN "processed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "processedAt" TIMESTAMPTZ(3);
UPDATE "payment_event" SET "processed" = true, "processedAt" = "createdAt";
CREATE UNIQUE INDEX "payment_event_provider_eventId_key" ON "payment_event"("provider", "eventId");

ALTER TABLE "subscription_upgrade"
  ADD COLUMN "previousPeriodEnd" TIMESTAMPTZ(3),
  ADD COLUMN "newPeriodEnd" TIMESTAMPTZ(3);

CREATE TABLE "subscription_audit_log" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "subscriptionId" BIGINT,
  "orderId" BIGINT,
  "action" TEXT NOT NULL,
  "previousState" JSONB,
  "newState" JSONB,
  "context" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_audit_log_userId_action_createdAt_idx" ON "subscription_audit_log"("userId", "action", "createdAt");
CREATE INDEX "subscription_audit_log_subscriptionId_createdAt_idx" ON "subscription_audit_log"("subscriptionId", "createdAt");
CREATE INDEX "subscription_audit_log_orderId_createdAt_idx" ON "subscription_audit_log"("orderId", "createdAt");
ALTER TABLE "subscription_audit_log" ADD CONSTRAINT "subscription_audit_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
