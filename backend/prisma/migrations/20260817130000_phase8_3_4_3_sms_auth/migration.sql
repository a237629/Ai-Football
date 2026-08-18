CREATE TABLE "sms_authentication_event" (
  "id" BIGSERIAL NOT NULL,
  "phoneHash" TEXT NOT NULL,
  "phoneMasked" TEXT NOT NULL,
  "ipHash" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "reasonCode" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_authentication_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sms_authentication_event_phoneHash_event_createdAt_idx" ON "sms_authentication_event"("phoneHash", "event", "createdAt");
CREATE INDEX "sms_authentication_event_ipHash_event_createdAt_idx" ON "sms_authentication_event"("ipHash", "event", "createdAt");
CREATE INDEX "sms_authentication_event_createdAt_idx" ON "sms_authentication_event"("createdAt");
