# Phase 8.2.10 Official Market Overlap Diagnosis

## Scope

- Business date: `2026-08-13`
- Official entries: JC 10 + BD 28 = 38
- Baseline unique cards: 35
- Baseline overlaps: 2
- Corrected unique cards: 31
- Corrected overlaps: 7

## Root Cause

The legacy aggregation accepted provider fixture IDs and existing `matchId` values without first validating them against canonical home/away identities. It then fell back to normalized raw names with edit-distance matching. This caused two failures:

1. valid JC/BD overlaps with different official Chinese aliases were left split;
2. stale provider metadata could merge unrelated teams. BD entry 1895 (`罗萨里奥中央 vs 科林蒂安`) referenced match 3602 / fixture 1547761, which belongs to `米拉索尔 vs 基多体育大学`.

The corrected resolver rejects provider or match links contradicted by canonical team identities and never uses code-only, raw-name-only, or global fuzzy matching.

## Confirmed Overlaps

| Aggregate | JC | BD | Canonical match | Kickoff delta | Resolution |
|---|---:|---:|---|---:|---|
| 6 | 竞彩002 | 北单0024 | 克拉约瓦大学 vs 库奥皮奥 | 5 min | canonical teams + date + tolerance |
| 8 | 竞彩003 | 北单0026 | 帕福斯 vs 萨尔茨堡 | 5 min | canonical teams + date + tolerance |
| 16 | 竞彩004 | 北单0034 | 雷克雅未克维京人 vs 图恩 | 5 min | canonical teams + date + tolerance |
| 20 | 竞彩006 | 北单0037 | 格拉斯哥流浪者 vs 比亚韦斯托克 | 5 min | canonical teams + date + tolerance |
| 21 | 竞彩007 | 北单0038 | 安德莱赫特 vs 塞萨洛尼基 | 5 min | canonical teams + date + tolerance |
| 24 | 竞彩008 | 北单0041 | 哈茨 vs 本菲卡 | 5 min | provider fixture / existing match |
| 26 | 竞彩009 | 北单0043 | 米拉索尔 vs 基多体育大学 | 5 min | provider fixture / existing match |

## Rejected False Overlap

- JC 竞彩010: 罗萨里奥中央 vs 科林蒂安, 2026-08-14 00:30 UTC
- BD 北单0046: 罗萨里奥中央 vs 科林蒂安, 2026-08-13 22:00 UTC
- Kickoff delta: 150 minutes
- Decision: do not merge. The BD row's stale match/fixture reference was ignored because its canonical teams contradict match 3602.

## Count Invariant

`unique matches = JC + BD - overlap = 10 + 28 - 7 = 31`

Result: PASS.
