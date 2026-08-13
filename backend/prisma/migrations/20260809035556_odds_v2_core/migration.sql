-- CreateEnum
CREATE TYPE "OddsV2SourceType" AS ENUM ('SPORTTERY', 'BOOKMAKER', 'LIVE_AGGREGATED');

-- CreateEnum
CREATE TYPE "OddsV2Phase" AS ENUM ('PRE_MATCH', 'LIVE');

-- CreateTable
CREATE TABLE "BookmakerV2" (
    "id" BIGSERIAL NOT NULL,
    "provider" TEXT NOT NULL,
    "externalBookmakerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BookmakerV2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OddsMarketDefinitionV2" (
    "id" BIGSERIAL NOT NULL,
    "provider" TEXT NOT NULL,
    "sourceType" "OddsV2SourceType" NOT NULL,
    "phase" "OddsV2Phase" NOT NULL,
    "externalMarketId" TEXT NOT NULL,
    "externalName" TEXT NOT NULL,
    "marketKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OddsMarketDefinitionV2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OddsSnapshotV2" (
    "id" BIGSERIAL NOT NULL,
    "matchId" INTEGER,
    "officialMarketEntryId" INTEGER,
    "fixtureId" TEXT,
    "sourceType" "OddsV2SourceType" NOT NULL,
    "provider" TEXT NOT NULL,
    "phase" "OddsV2Phase" NOT NULL,
    "bookmakerId" BIGINT,
    "marketDefinitionId" BIGINT,
    "marketKey" TEXT NOT NULL,
    "providerMarketId" TEXT,
    "providerMarketName" TEXT NOT NULL,
    "lineValue" DECIMAL(10,4),
    "lineRaw" TEXT,
    "lineKey" TEXT NOT NULL,
    "identityHash" TEXT NOT NULL,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "freshnessThresholdSecs" INTEGER NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OddsSnapshotV2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OddsSelectionV2" (
    "id" BIGSERIAL NOT NULL,
    "snapshotId" BIGINT NOT NULL,
    "selectionKey" TEXT NOT NULL,
    "selectionLabel" TEXT NOT NULL,
    "odds" DECIMAL(12,5),
    "handicap" TEXT,
    "main" BOOLEAN,
    "suspended" BOOLEAN,

    CONSTRAINT "OddsSelectionV2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OddsLatestV2" (
    "id" BIGSERIAL NOT NULL,
    "identityHash" TEXT NOT NULL,
    "snapshotId" BIGINT NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OddsLatestV2_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OddsSyncCursorV2" (
    "id" BIGSERIAL NOT NULL,
    "provider" TEXT NOT NULL,
    "phase" "OddsV2Phase" NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "fixtureId" TEXT,
    "officialMarketEntryId" INTEGER,
    "lastRequestedAt" TIMESTAMPTZ(3),
    "lastSuccessfulAt" TIMESTAMPTZ(3),
    "nextDueAt" TIMESTAMPTZ(3),
    "lastSourceUpdatedAt" TIMESTAMPTZ(3),
    "lastPayloadHash" TEXT,
    "lastResult" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OddsSyncCursorV2_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookmakerV2_normalizedName_idx" ON "BookmakerV2"("normalizedName");

-- CreateIndex
CREATE INDEX "BookmakerV2_active_provider_idx" ON "BookmakerV2"("active", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "BookmakerV2_provider_externalBookmakerId_key" ON "BookmakerV2"("provider", "externalBookmakerId");

-- CreateIndex
CREATE INDEX "OddsMarketDefinitionV2_marketKey_active_idx" ON "OddsMarketDefinitionV2"("marketKey", "active");

-- CreateIndex
CREATE UNIQUE INDEX "OddsMarketDefinitionV2_provider_sourceType_phase_externalMa_key" ON "OddsMarketDefinitionV2"("provider", "sourceType", "phase", "externalMarketId");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_matchId_sourceType_phase_marketKey_capturedA_idx" ON "OddsSnapshotV2"("matchId", "sourceType", "phase", "marketKey", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_officialMarketEntryId_marketKey_capturedAt_idx" ON "OddsSnapshotV2"("officialMarketEntryId", "marketKey", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_bookmakerId_marketKey_lineKey_capturedAt_idx" ON "OddsSnapshotV2"("bookmakerId", "marketKey", "lineKey", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_fixtureId_provider_capturedAt_idx" ON "OddsSnapshotV2"("fixtureId", "provider", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_identityHash_payloadHash_capturedAt_idx" ON "OddsSnapshotV2"("identityHash", "payloadHash", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_marketDefinitionId_capturedAt_idx" ON "OddsSnapshotV2"("marketDefinitionId", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSnapshotV2_capturedAt_idx" ON "OddsSnapshotV2"("capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OddsSnapshotV2_identityHash_capturedAt_key" ON "OddsSnapshotV2"("identityHash", "capturedAt");

-- CreateIndex
CREATE INDEX "OddsSelectionV2_selectionKey_snapshotId_idx" ON "OddsSelectionV2"("selectionKey", "snapshotId");

-- CreateIndex
CREATE UNIQUE INDEX "OddsSelectionV2_snapshotId_selectionKey_key" ON "OddsSelectionV2"("snapshotId", "selectionKey");

-- CreateIndex
CREATE UNIQUE INDEX "OddsLatestV2_identityHash_key" ON "OddsLatestV2"("identityHash");

-- CreateIndex
CREATE UNIQUE INDEX "OddsLatestV2_snapshotId_key" ON "OddsLatestV2"("snapshotId");

-- CreateIndex
CREATE INDEX "OddsLatestV2_lastSeenAt_idx" ON "OddsLatestV2"("lastSeenAt");

-- CreateIndex
CREATE INDEX "OddsSyncCursorV2_nextDueAt_provider_phase_idx" ON "OddsSyncCursorV2"("nextDueAt", "provider", "phase");

-- CreateIndex
CREATE INDEX "OddsSyncCursorV2_officialMarketEntryId_provider_idx" ON "OddsSyncCursorV2"("officialMarketEntryId", "provider");

-- CreateIndex
CREATE INDEX "OddsSyncCursorV2_fixtureId_provider_idx" ON "OddsSyncCursorV2"("fixtureId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "OddsSyncCursorV2_provider_phase_subjectKey_key" ON "OddsSyncCursorV2"("provider", "phase", "subjectKey");

-- AddForeignKey
ALTER TABLE "OddsSnapshotV2" ADD CONSTRAINT "OddsSnapshotV2_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsSnapshotV2" ADD CONSTRAINT "OddsSnapshotV2_officialMarketEntryId_fkey" FOREIGN KEY ("officialMarketEntryId") REFERENCES "official_market_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsSnapshotV2" ADD CONSTRAINT "OddsSnapshotV2_bookmakerId_fkey" FOREIGN KEY ("bookmakerId") REFERENCES "BookmakerV2"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsSnapshotV2" ADD CONSTRAINT "OddsSnapshotV2_marketDefinitionId_fkey" FOREIGN KEY ("marketDefinitionId") REFERENCES "OddsMarketDefinitionV2"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsSelectionV2" ADD CONSTRAINT "OddsSelectionV2_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "OddsSnapshotV2"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsLatestV2" ADD CONSTRAINT "OddsLatestV2_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "OddsSnapshotV2"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OddsSyncCursorV2" ADD CONSTRAINT "OddsSyncCursorV2_officialMarketEntryId_fkey" FOREIGN KEY ("officialMarketEntryId") REFERENCES "official_market_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Odds V2 invariants are enforced in PostgreSQL, not only in application code.
ALTER TABLE "OddsSnapshotV2"
  ADD CONSTRAINT "OddsSnapshotV2_subject_required_check"
    CHECK ("matchId" IS NOT NULL OR "officialMarketEntryId" IS NOT NULL),
  ADD CONSTRAINT "OddsSnapshotV2_source_shape_check"
    CHECK (
      ("sourceType" = 'SPORTTERY' AND "phase" = 'PRE_MATCH' AND "officialMarketEntryId" IS NOT NULL AND "bookmakerId" IS NULL)
      OR
      ("sourceType" = 'BOOKMAKER' AND "matchId" IS NOT NULL AND "bookmakerId" IS NOT NULL)
      OR
      ("sourceType" = 'LIVE_AGGREGATED' AND "phase" = 'LIVE' AND "matchId" IS NOT NULL AND "bookmakerId" IS NULL)
    ),
  ADD CONSTRAINT "OddsSnapshotV2_identity_hash_length_check" CHECK (length("identityHash") = 64),
  ADD CONSTRAINT "OddsSnapshotV2_payload_hash_length_check" CHECK (length("payloadHash") = 64),
  ADD CONSTRAINT "OddsSnapshotV2_freshness_positive_check" CHECK ("freshnessThresholdSecs" > 0),
  ADD CONSTRAINT "OddsSnapshotV2_line_key_not_empty_check" CHECK (length(btrim("lineKey")) > 0);

ALTER TABLE "OddsLatestV2"
  ADD CONSTRAINT "OddsLatestV2_identity_hash_length_check" CHECK (length("identityHash") = 64),
  ADD CONSTRAINT "OddsLatestV2_payload_hash_length_check" CHECK (length("payloadHash") = 64);

ALTER TABLE "OddsSyncCursorV2"
  ADD CONSTRAINT "OddsSyncCursorV2_subject_required_check"
    CHECK ("fixtureId" IS NOT NULL OR "officialMarketEntryId" IS NOT NULL),
  ADD CONSTRAINT "OddsSyncCursorV2_payload_hash_length_check"
    CHECK ("lastPayloadHash" IS NULL OR length("lastPayloadHash") = 64);
