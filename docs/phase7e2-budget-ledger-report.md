# Phase 7E.2 Budget Ledger Report

| Resource | Status | Limit | Used | Remaining | Mode | Evidence |
|---|---:|---:|---:|---:|---|---|
| PROVIDER_REQUEST (initial) | AVAILABLE | 20 | 0 | 20 | CANARY | ledger id 1 |
| PROVIDER_REQUEST (capture) | CONSUMED | 20 | 7 | 13 | CANARY | ledger id 2, SyncLog 1444 |
| FIXTURE_FETCH | CONSUMED | 200 | 70 | 130 | CANARY | 70 received, 68 unique persisted |
| LOCAL_REPLAY (safety-gate attempt) | FAILED | 0 | 0 | 0 | CANARY | dotenv restored the key; guard stopped before replay/provider use |
| LOCAL_REPLAY | REPLAY_ONLY | 0 | 0 | 0 | CANARY | 2 passing audit runs, DATABASE, providerRequests=0 |
| COMBO_EVALUATION | CONSUMED | 2 | 2 | 0 | CANARY | 2 audit attestations for PHASE7E2-70 and PHASE7E2-60 |

All four required ledger statuses are represented: `AVAILABLE`, `CONSUMED`, `REPLAY_ONLY`, and `FAILED`. The failed row records a safe precondition failure; it consumed no budget and was followed by passing explicitly provider-blocked replays. Validation reruns appended audit attestations without deleting history; the scripts now prevent further duplicate ledger rows and raw capture automatically switches to `REPLAY_ONLY` when sufficient database rows exist.
