CREATE TABLE "subscription_product" (
  "id" SERIAL NOT NULL, "code" TEXT NOT NULL, "plan" TEXT NOT NULL, "displayName" TEXT NOT NULL,
  "positioning" TEXT NOT NULL, "amount" INTEGER NOT NULL, "currency" TEXT NOT NULL DEFAULT 'CNY',
  "billingPeriod" TEXT NOT NULL, "entitlements" JSONB NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL, CONSTRAINT "subscription_product_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_product_code_key" ON "subscription_product"("code");
CREATE INDEX "subscription_product_plan_active_sortOrder_idx" ON "subscription_product"("plan", "active", "sortOrder");

CREATE TABLE "subscription" (
  "id" BIGSERIAL NOT NULL, "userId" INTEGER NOT NULL, "productId" INTEGER NOT NULL, "plan" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE', "startsAt" TIMESTAMPTZ(3) NOT NULL, "endsAt" TIMESTAMPTZ(3) NOT NULL,
  "sandbox" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL, CONSTRAINT "subscription_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_userId_status_endsAt_idx" ON "subscription"("userId", "status", "endsAt");
CREATE INDEX "subscription_plan_status_endsAt_idx" ON "subscription"("plan", "status", "endsAt");

CREATE TABLE "subscription_order" (
  "id" BIGSERIAL NOT NULL, "orderNo" TEXT NOT NULL, "userId" INTEGER NOT NULL, "productId" INTEGER NOT NULL,
  "subscriptionId" BIGINT, "amount" INTEGER NOT NULL, "clientAmount" INTEGER, "currency" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING', "sandbox" BOOLEAN NOT NULL DEFAULT true, "paidAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "subscription_order_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_order_orderNo_key" ON "subscription_order"("orderNo");
CREATE INDEX "subscription_order_userId_status_createdAt_idx" ON "subscription_order"("userId", "status", "createdAt");

CREATE TABLE "payment_event" (
  "id" BIGSERIAL NOT NULL, "eventId" TEXT NOT NULL, "orderId" BIGINT NOT NULL, "eventType" TEXT NOT NULL,
  "payload" JSONB NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_event_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_event_eventId_key" ON "payment_event"("eventId");
CREATE INDEX "payment_event_orderId_eventType_idx" ON "payment_event"("orderId", "eventType");

CREATE TABLE "subscription_upgrade" (
  "id" BIGSERIAL NOT NULL, "userId" INTEGER NOT NULL, "orderId" BIGINT NOT NULL,
  "previousPlan" TEXT NOT NULL, "newPlan" TEXT NOT NULL, "upgradeAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_upgrade_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_upgrade_userId_upgradeAt_idx" ON "subscription_upgrade"("userId", "upgradeAt");

ALTER TABLE "subscription" ADD CONSTRAINT "subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_productId_fkey" FOREIGN KEY ("productId") REFERENCES "subscription_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_order" ADD CONSTRAINT "subscription_order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_order" ADD CONSTRAINT "subscription_order_productId_fkey" FOREIGN KEY ("productId") REFERENCES "subscription_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_order" ADD CONSTRAINT "subscription_order_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_event" ADD CONSTRAINT "payment_event_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_upgrade" ADD CONSTRAINT "subscription_upgrade_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_upgrade" ADD CONSTRAINT "subscription_upgrade_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
