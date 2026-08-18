# Phase 7E.2 Historical Form Report

- Result: PASS
- Source: REAL_HISTORICAL_FORM
- Replay source: DATABASE
- last5 snapshots: 69
- last10 snapshots: 69
- Metrics persisted: W/D/L, goals for/against, clean sheets, scoring rate, defensive rate
- Look-ahead rule: fixture date < calculation time
- LIVE calculation vs REPLAY maximum error: 0

`HistoricalFormSnapshot` persists both windows per team. `matches` may be below the requested window when the raw database has fewer fixtures for an opponent; the actual sample count and fixture IDs remain explicit, and no rows are padded or simulated.
