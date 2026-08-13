# Phase 7E.2 Canary Audit

| Gate | Result | Evidence |
|---|---|---|
| Budget reset | PASS | 0/20 at start; prior 14 requests isolated to 2026-08-11 |
| Hard request budget | PASS | 7/20 used |
| Raw database persistence | PASS | 68 unique fixtures |
| Competition coverage | PASS | five major leagues + UEFA + Asia |
| Identity chain | PASS | 69/69 verified mappings; no Unknown Team |
| last5/last10 snapshots | PASS | 69 + 69 |
| Provider-disabled replay | PASS | DATABASE, providerRequests=0 |
| LIVE/REPLAY consistency | PASS | maximum error 0 |
| 70/60 reevaluation | PASS | two REAL_HISTORICAL_FORM CANARY rows |
| Observation persistence | PASS | two OBSERVING rows; no auto execution |
| Core formula/model/provider unchanged | PASS | additive historical evidence layer only |

The 70 returned rows deduplicate to 68 because two real fixtures appeared in more than one seed team's last-10 response. Deduplication is enforced by `(provider, fixtureId)` and does not delete history.
