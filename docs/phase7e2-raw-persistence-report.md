# Phase 7E.2 Raw Persistence Report

- Result: PASS
- Provider: API_FOOTBALL
- Provider requests: 7
- Raw fixture responses: 70
- Unique database rows: 68
- Storage: PostgreSQL table `historical_fixture_raw` (not file/cache)
- Required columns persisted: fixtureId, provider, league, season, date, homeTeamRaw, awayTeamRaw, homeTeamId, awayTeamId, eventRawJson, lineupRawJson, statRawJson, oddsRawJson, createdAt

Coverage:

| Category | Verified database evidence |
|---|---|
| Premier League | leagueId 39, 5 fixtures |
| La Liga | leagueId 140, 7 fixtures |
| Serie A | leagueId 135, 5 fixtures |
| Bundesliga | leagueId 78, 4 fixtures |
| Ligue 1 | leagueId 61, 6 fixtures |
| European competitions | UEFA Champions League (2): 4; UEFA Europa League (3): 3 |
| Asian competitions | Saudi Pro League (307): 5; King's Cup (504): 1 |

All rows have leagueId, season, canonical homeTeamId and awayTeamId. The payload fields preserve the provider response; missing optional embedded lineup/stat/odds arrays are stored as empty JSON arrays rather than fabricated data.
