# Phase 8.2.10 Match Detail Error Diagnosis

## Symptoms

- The list API returned valid cards and every legacy detail API request returned HTTP 200.
- Clicking some cards still triggered the Next.js runtime error overlay.
- The reproduced frontend exception was `Cannot read properties of undefined (reading 'home')` in `TeamIntelligence` (the same structural issue also affected AI modules in older captures).

## Root Cause

The list route used a negative value derived directly from `officialEntryId`. The controller treated every negative ID as `OFFICIAL_ONLY` and returned a reduced `teamIntelligence` object even when that official entry was already linked to a real Match. The detail page then mounted full-data components and read missing nested fields.

This mixed three identifiers:

- `officialEntryId`: source row identity;
- `aggregatedMatchId`: real Match identity used by AI, Decision, Favorite and Follow;
- detail route identity.

## Recovery

- Added persistent `OfficialMatchAggregate` with 1:N official entries.
- Added stable `detailMatchId` namespace (`-100000000 - aggregateId`), independent from source entry IDs and future enrichment.
- `GET /api/matches/{detailMatchId}` resolves the aggregate first.
- If `primaryMatchId` exists, the API loads the full Match detail and overlays official market fields.
- If no Match exists, it returns a renderable `OFFICIAL_ONLY` response and the UI displays a friendly data-pending panel instead of mounting unsupported advanced modules.
- Added route error boundaries with reload and return-list recovery actions.

## Verification

- Visible detail routes: 31
- HTTP 200: 31/31
- Authenticated Chrome smoke: one `OFFICIAL_ONLY` and one bound Match route opened without React runtime errors or Next error overlay.
- Repeated list reads returned identical aggregate/detail IDs.

Result: PASS.
