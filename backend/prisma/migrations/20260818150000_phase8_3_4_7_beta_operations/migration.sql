CREATE TABLE "beta_operational_incident" (
  "id" BIGSERIAL NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "details" JSONB,
  "detectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMPTZ(3),
  "acknowledgedBy" INTEGER,
  "resolvedAt" TIMESTAMPTZ(3),
  "resolvedBy" INTEGER,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "beta_operational_incident_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "beta_operational_incident_fingerprint_key" ON "beta_operational_incident"("fingerprint");
CREATE INDEX "beta_operational_incident_status_severity_detectedAt_idx" ON "beta_operational_incident"("status", "severity", "detectedAt");

CREATE TABLE "daily_beta_operations_snapshot" (
  "id" BIGSERIAL NOT NULL,
  "date" TEXT NOT NULL,
  "metrics" JSONB NOT NULL,
  "healthLevel" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "daily_beta_operations_snapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_beta_operations_snapshot_date_key" ON "daily_beta_operations_snapshot"("date");
CREATE INDEX "daily_beta_operations_snapshot_createdAt_idx" ON "daily_beta_operations_snapshot"("createdAt");

CREATE TABLE "beta_feedback" (
  "id" BIGSERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "category" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "page" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "beta_feedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "beta_feedback_status_createdAt_idx" ON "beta_feedback"("status", "createdAt");
CREATE INDEX "beta_feedback_userId_createdAt_idx" ON "beta_feedback"("userId", "createdAt");
ALTER TABLE "beta_feedback" ADD CONSTRAINT "beta_feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "application_http_error" (
  "id" BIGSERIAL NOT NULL,
  "method" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "statusCode" INTEGER NOT NULL,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "application_http_error_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "application_http_error_occurredAt_statusCode_idx" ON "application_http_error"("occurredAt", "statusCode");
