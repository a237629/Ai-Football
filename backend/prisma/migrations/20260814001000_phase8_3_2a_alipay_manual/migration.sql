ALTER TABLE "subscription_order"
  ADD COLUMN "paymentProvider" TEXT NOT NULL DEFAULT 'SANDBOX',
  ADD COLUMN "paymentQrCodeId" INTEGER,
  ADD COLUMN "submittedAt" TIMESTAMPTZ(3),
  ADD COLUMN "lastReviewedAt" TIMESTAMPTZ(3),
  ADD COLUMN "reviewCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "conflictStatus" TEXT;

CREATE TABLE "payment_qr_code" (
  "id" SERIAL PRIMARY KEY, "provider" TEXT NOT NULL DEFAULT 'ALIPAY_MANUAL',
  "productId" INTEGER NOT NULL, "amount" INTEGER NOT NULL, "currency" TEXT NOT NULL DEFAULT 'CNY',
  "imageUrl" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'STANDBY', "priority" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "payment_qr_code_provider_productId_status_priority_idx" ON "payment_qr_code"("provider", "productId", "status", "priority");
ALTER TABLE "payment_qr_code" ADD CONSTRAINT "payment_qr_code_productId_fkey" FOREIGN KEY ("productId") REFERENCES "subscription_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_order" ADD CONSTRAINT "subscription_order_paymentQrCodeId_fkey" FOREIGN KEY ("paymentQrCodeId") REFERENCES "payment_qr_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "manual_payment_confirmation" (
  "id" BIGSERIAL PRIMARY KEY, "orderId" BIGINT NOT NULL UNIQUE, "userId" INTEGER NOT NULL,
  "amount" INTEGER NOT NULL, "confirmedBy" INTEGER NOT NULL, "confirmedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "manual_payment_confirmation_confirmedBy_confirmedAt_idx" ON "manual_payment_confirmation"("confirmedBy", "confirmedAt");
ALTER TABLE "manual_payment_confirmation" ADD CONSTRAINT "manual_payment_confirmation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manual_payment_confirmation" ADD CONSTRAINT "manual_payment_confirmation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "manual_payment_issue" (
  "id" BIGSERIAL PRIMARY KEY, "orderId" BIGINT NOT NULL, "userId" INTEGER NOT NULL, "type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN', "notes" TEXT, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "manual_payment_issue_orderId_status_createdAt_idx" ON "manual_payment_issue"("orderId", "status", "createdAt");
ALTER TABLE "manual_payment_issue" ADD CONSTRAINT "manual_payment_issue_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manual_payment_issue" ADD CONSTRAINT "manual_payment_issue_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "manual_refund_confirmation" (
  "id" BIGSERIAL PRIMARY KEY, "orderId" BIGINT NOT NULL, "userId" INTEGER NOT NULL, "amount" INTEGER NOT NULL,
  "reason" TEXT NOT NULL, "confirmedBy" INTEGER NOT NULL, "confirmedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT
);
CREATE INDEX "manual_refund_confirmation_orderId_confirmedAt_idx" ON "manual_refund_confirmation"("orderId", "confirmedAt");
ALTER TABLE "manual_refund_confirmation" ADD CONSTRAINT "manual_refund_confirmation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manual_refund_confirmation" ADD CONSTRAINT "manual_refund_confirmation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "payment_admin_action" (
  "id" BIGSERIAL PRIMARY KEY, "adminUserId" INTEGER NOT NULL, "orderId" BIGINT, "action" TEXT NOT NULL,
  "context" JSONB, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "payment_admin_action_adminUserId_action_createdAt_idx" ON "payment_admin_action"("adminUserId", "action", "createdAt");
CREATE INDEX "payment_admin_action_orderId_createdAt_idx" ON "payment_admin_action"("orderId", "createdAt");
ALTER TABLE "payment_admin_action" ADD CONSTRAINT "payment_admin_action_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_admin_action" ADD CONSTRAINT "payment_admin_action_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "subscription_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
