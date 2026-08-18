# Odds V2 Phase 1：Prisma Migration + Sporttery HAD/HHAD 正式落库报告

验收日期：2026-08-09  
验收业务日：2026-08-08  
结果：`PASS`  
范围：Odds V2 数据库、Sporttery Writer、去重、Latest、Cursor、手动同步与查询接口。

本阶段没有接入 API-Football PRE_MATCH/LIVE 正式同步，没有赔率 Cron，没有修改赔率 UI/AI，没有删除或迁移 Legacy 数据，也没有使用 Mock。

## 1. Migration 结果

迁移：`20260809035556_odds_v2_core`。

- `prisma migrate deploy`：成功。
- `prisma generate`：成功。
- `prisma migrate status`：23个 migration，数据库 schema up to date。
- 迁移 SQL 经人工检查只有新增 enum、表、索引、外键和 CHECK。
- 没有 `DROP TABLE`、`DROP COLUMN`，未删除或改写 Match、OfficialMarketEntry、TeamAlias、JingcaiMatch、BeidanMatch、User 或 Legacy 赔率表。

首次 generate 因运行中的本项目后端占用 Windows Prisma query engine DLL 而失败；确认 PID 对应本项目3001端口后停止该进程，随后 generate 成功。

## 2. 新增表

| 表 | 职责 |
|---|---|
| BookmakerV2 | 未来具名海外 bookmaker 身份；本阶段保持0行 |
| OddsMarketDefinitionV2 | Provider market 到 canonical market 定义 |
| OddsSnapshotV2 | 不可变赔率历史快照 |
| OddsSelectionV2 | Snapshot 下的 HOME/DRAW/AWAY 等 selection |
| OddsLatestV2 | 每个 identity 的当前最新 Snapshot 与 lastSeenAt |
| OddsSyncCursorV2 | Provider/subject 请求及成功游标 |

新增枚举：`OddsV2SourceType`、`OddsV2Phase`。

补齐关系：

- `Match.oddsSnapshotsV2 -> OddsSnapshotV2.matchId`
- `OfficialMarketEntry.oddsSnapshotsV2 -> OddsSnapshotV2.officialMarketEntryId`
- `OfficialMarketEntry.oddsSyncCursorsV2 -> OddsSyncCursorV2.officialMarketEntryId`

## 3. 数据库 CHECK

迁移 SQL 建立：

- `OddsSnapshotV2_subject_required_check`：matchId / officialMarketEntryId 至少一个存在。
- `OddsSnapshotV2_source_shape_check`：约束 SPORTTERY、BOOKMAKER、LIVE_AGGREGATED 的 phase、entry、match、bookmaker 组合。
- `OddsSnapshotV2_identity_hash_length_check`：identityHash 长度64。
- `OddsSnapshotV2_payload_hash_length_check`：payloadHash 长度64。
- `OddsSnapshotV2_freshness_positive_check`：freshnessThresholdSecs > 0。
- `OddsSnapshotV2_line_key_not_empty_check`：lineKey trim 后非空。
- Latest 的 identityHash/payloadHash 长度约束。
- Cursor 必须有 fixtureId 或 officialMarketEntryId，lastPayloadHash 非空时长度64。

这些约束由 PostgreSQL 执行，不依赖 TypeScript。

## 4. Sporttery Writer 架构

```text
POST /admin/odds-v2/sporttery/sync
  -> latest OfficialMarketSnapshot(JINGCAI, businessDate)
  -> 与 Preview 共用 SportteryOddsAdapter
  -> businessDate + officialCode 精确绑定 JINGCAI OfficialMarketEntry
  -> HAD / HHAD 三项有效性检查
  -> identityHash + payloadHash
  -> transaction: Snapshot + Selections + Latest + Cursor
```

Writer 不使用球队字符串匹配，不读取北单 entry，不调用 ProviderFactory，不包含 Mock fallback，也没有 Cron decorator。

若 OfficialMarketEntry 的 matchId 当前无法解析为现存 Match，Writer 会保留官方 entry 绑定并将 Snapshot.matchId 置空；Sporttery 权威主体始终是 JINGCAI OfficialMarketEntry。

## 5. HAD 数量

从最新原始官方快照重新计算：

- 官方 feed：20场。
- HAD 三项有效：18场。
- 正式创建 `SPORTTERY_HAD` Snapshot：18条。
- lineKey：`NO_LINE`。
- 每条必须同时具有 HOME、DRAW、AWAY 三项且赔率 > 0。

缺少任意一项、非法数字、零或负数时不创建可用 Snapshot，不转换成0。

## 6. HHAD 数量

- HHAD 三项有效：20场。
- 正式创建 `SPORTTERY_HHAD` Snapshot：20条。
- lineValue/lineKey 由真实 goalLine 标准化。
- 不同 goalLine 属于不同 identity，不会互相覆盖。

CRS / TTG / HAFU 当前快照没有可用完整赔率，本阶段没有创建空 Snapshot 或0赔率。

## 7. Snapshot 数量

首次同步：

```text
18 HAD + 20 HHAD = 38 OddsSnapshotV2
```

数据库最终 SPORTTERY Snapshot：38条。

`capturedAt = 2026-08-08T11:47:28.063Z`，严格来自 `OfficialMarketSnapshot.fetchedAt`，不是 Writer 执行时间。

## 8. Selection 数量

每个 HAD/HHAD Snapshot 固定3个有效 selection：HOME、DRAW、AWAY。

```text
38 × 3 = 114 OddsSelectionV2
```

数据库最终 Selection：114条，没有 null/0 selection。

## 9. Latest 数量

- `OddsLatestV2`：38条。
- 每个 identityHash 唯一。
- 每个 snapshotId 唯一。
- Latest.snapshotId 与当前 Snapshot 一致。
- `OddsSyncCursorV2`：20条，每个 JINGCAI OfficialMarketEntry 一条 Sporttery cursor。
- `BookmakerV2`：0条，符合 Sporttery bookmaker 必须为空。

## 10. 第一次 Sync 结果

```json
{
  "businessDate": "2026-08-08",
  "sourceSnapshotFetchedAt": "2026-08-08T11:47:28.063Z",
  "officialFeedMatches": 20,
  "matchedOfficialEntries": 20,
  "hadAvailable": 18,
  "hhadAvailable": 20,
  "createdSnapshots": 38,
  "unchangedSnapshots": 0,
  "createdSelections": 114,
  "updatedLatest": 38,
  "skippedInvalid": 0,
  "skippedNoEntry": 0,
  "status": "SUCCESS",
  "writeDatabase": true
}
```

## 11. 第二次幂等 Sync 结果

对完全相同的 source snapshot 立即再次执行：

```json
{
  "createdSnapshots": 0,
  "createdSelections": 0,
  "unchangedSnapshots": 38,
  "updatedLatest": 38,
  "status": "SUCCESS"
}
```

随后通过真实 HTTP endpoint 再次执行仍为 `created=0 / unchanged=38`。相同 payload 只触碰 Latest.lastSeenAt 和 Cursor，不生成重复历史。

## 12. 5场人工抽查

以下为5场不同比赛，均与原始 `subMatchList[].oddsList` 逐值核对：

| 官方编号 | 比赛 | market | line | HOME | DRAW | AWAY | capturedAt | sourceUpdatedAt | Snapshot.id | Latest.snapshotId |
|---|---|---|---|---:|---:|---:|---|---|---:|---:|
| 周六006 | 瓦勒伦加 vs 博德闪耀 | SPORTTERY_HHAD | 1 | 2.58 | 4.05 | 2.02 | 2026-08-08T11:47:28.063Z | null | 45 | 45 |
| 周六007 | 女王公园巡游者 vs 米尔沃尔 | SPORTTERY_HAD | NO_LINE | 2.77 | 3.25 | 2.17 | 同上 | null | 46 | 46 |
| 周六008 | 厄尔格里特 vs AIK索尔纳 | SPORTTERY_HHAD | 1 | 1.52 | 4.08 | 4.42 | 同上 | null | 49 | 49 |
| 周六009 | 西汉姆联 vs 朴次茅斯 | SPORTTERY_HAD | NO_LINE | 1.31 | 4.60 | 6.75 | 同上 | null | 50 | 50 |
| 周六010 | 斯旺西 vs 伯明翰 | SPORTTERY_HAD | NO_LINE | 2.70 | 3.05 | 2.32 | 同上 | null | 52 | 52 |

结果：`5/5一致`，包括 line、三项赔率和 Latest 指向。

## 13. sourceUpdatedAt 情况

38/38 Snapshot 的原始 `updateDate/updateTime` 为空，因此：

```text
sourceUpdatedAt = null
sourceUpdateKnown = false
```

没有用 Writer 执行时间或 source snapshot fetchedAt 冒充官方源更新时间。

## 14. Freshness 处理

DTO 同时返回：

- capturedAt
- sourceUpdatedAt
- sourceUpdateKnown
- freshnessStatus / threshold / isFresh
- `isSourceOpening=false`
- `openingLabel=FIRST_CAPTURED`

sourceUpdatedAt 为空时 freshness reference 回退到 capturedAt，但仍明确 `sourceUpdateKnown=false`。本地第一条只能显示“首次采集”，不能显示“初盘”。

## 15. 历史查询结果

接口：

```text
GET /matches/:matchId/sporttery-odds/history
  ?marketKey=SPORTTERY_HAD
  &lineKey=NO_LINE
  &from=...
  &to=...
  &page=1
  &pageSize=20
```

验收比赛：matchId 746。

- status：OK。
- total：1。
- returned：1。
- 必须指定 HAD/HHAD marketKey 和 lineKey。
- pageSize 最大100。
- 查询不读取 Legacy OddsHistory。

## 16. Latest 查询性能

接口：`GET /matches/746/sporttery-odds`。

- status：OK。
- 返回 HAD + HHAD 共2个 Snapshot。
- 本地验收耗时：约25.844 ms（开发机单次测量，不作为生产SLA）。
- 查询入口为 `OddsLatestV2.findMany`，不是 `OddsSnapshotV2 ORDER BY capturedAt DESC`。

主要索引：

- `OddsLatestV2_identityHash_key`
- `OddsLatestV2_snapshotId_key`
- `OddsSnapshotV2_matchId_sourceType_phase_marketKey_capturedAt_idx`
- `OddsSnapshotV2_officialMarketEntryId_marketKey_capturedAt_idx`

## 17. Legacy 隔离验证

Writer 前后：

| Legacy表 | 前 | 后 |
|---|---:|---:|
| Odds | 0 | 0 |
| Handicap | 0 | 0 |
| OddsHistory | 34,791 | 34,791 |

完全未改变。新 Writer/Query Service 没有引用 Legacy model/service，也没有 fallback。

本阶段为收紧最终 identity，曾在精确断言 `38 Snapshot / 114 Selection / 38 Latest / 20 Cursor` 后清除仅由本阶段创建的 V2 验收数据并重新同步；最终数据使用不含 matchId 的权威 Sporttery identity。没有删除任何 Legacy 或既有业务数据。

## 18. Mock 隔离验证

- Writer 只读取真实 `OfficialMarketSnapshot`。
- 无 Snapshot 返回 `SOURCE_NO_DATA`。
- JSON 解析失败返回 `SOURCE_PARSE_ERROR`。
- 无官方 entry 统计 `skippedNoEntry`；全部缺失时返回 `UNMATCHED_OFFICIAL_ENTRY`。
- 没有 ProviderFactory、Mock Provider、随机数或静态赔率。
- Preview 继续保持 `writeDatabase=false`；正式 sync 明确 `writeDatabase=true`，二者共用同一 SportteryOddsAdapter。

## 19. 数据库约束测试

所有测试均直接执行数据库写入并在事务内回滚：

| 测试 | 结果 |
|---|---|
| SPORTTERY + bookmaker | 数据库拒绝，`OddsSnapshotV2_source_shape_check` |
| BOOKMAKER + bookmaker null | 数据库拒绝，同一 CHECK |
| LIVE_AGGREGATED + bookmaker非null | 数据库拒绝，同一 CHECK |
| SPORTTERY + officialMarketEntryId null | 数据库拒绝，同一 CHECK |
| 正常 SPORTTERY Snapshot | 数据库接受，随后测试事务回滚 |

结果：`5/5 PASS`。

## 20. NestJS build

`npm run build --workspace backend` / `nest build`：PASS。

## 21. Next.js build

`next build`：PASS，27个页面成功生成；本阶段没有修改前端。

## 22. TypeScript

- Backend `tsc --noEmit`：PASS。
- Frontend `tsc --noEmit`：PASS。
- `prisma validate`：PASS。
- `git diff --check`：见最终检查，必须为PASS。

## 23. 修改文件

Phase 1 修改/新增：

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260809035556_odds_v2_core/migration.sql`
- `backend/src/modules/odds-v2/adapters/sporttery-odds.adapter.ts`
- `backend/src/modules/odds-v2/sporttery-odds-writer.service.ts`
- `backend/src/modules/odds-v2/sporttery-odds-query.service.ts`
- `backend/src/modules/odds-v2/sporttery-odds.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/scripts/verify-odds-v2-sporttery-phase1.ts`
- `backend/package.json`
- `docs/odds-v2-sporttery-phase1-report.md`

未修改赔率 UI、AI、Legacy 同步、API-Football PRE_MATCH/LIVE 正式同步或任何自动 Cron。

## 24. 下一阶段建议

在确认本报告后再进入下一阶段，建议顺序：

1. 先为 Sporttery 设计合理的手动/计划同步频率和业务日快照触发，但不要与海外赔率任务同时上线。
2. 再实现 API-Football PRE_MATCH `Request Planner + BudgetGuard` dry-run，只输出计划，不写赔率。
3. 用完整业务日验证请求预算后，才批准4家公司、3市场的 PRE_MATCH Writer。

本阶段到此停止，等待确认。
