-- Official market identity is an immutable business-day snapshot. A canonical
-- Match must not be deleted while an official entry still references it.
ALTER TABLE "official_market_entry"
ADD CONSTRAINT "official_market_entry_matchId_fkey"
FOREIGN KEY ("matchId") REFERENCES "Match"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
