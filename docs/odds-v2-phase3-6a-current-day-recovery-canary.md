# Odds V2 Phase 3.6A 当前业务日恢复与 Canary 前置验收

验收日期：2026-08-10（Asia/Shanghai）  
最终结论：`PREMATCH_WORKER_CANARY_NOT_APPROVED`

## 1. 当前业务日

- businessDate：`2026-08-10`
- 北京时间窗口：`2026-08-10 10:00:00` 至 `2026-08-11 10:00:00`
- UTC 窗口：`2026-08-10T02:00:00.000Z` 至 `2026-08-11T02:00:00.000Z`

业务日规则未修改。

## 2. 竞彩官方 feed

使用现有 `SportteryJingcaiProvider` 人工执行一次真实同步：

| 字段 | 值 |
| --- | ---: |
| sourceStatus | SOURCE_OK |
| feedMatches | 3 |
| businessWindowMatches | 3 |
| createdEntries | 3 |
| updatedEntries | 0 |
| existingEntries | 0 |
| officialSnapshotId | 15 |

没有使用 Mock、历史复制或硬编码赛事。

## 3. 北单官方 feed

使用现有 `BeijingDanchangProvider` 人工执行一次真实同步：

| 字段 | 值 |
| --- | ---: |
| sourceStatus | SOURCE_OK |
| feedMatches | 18 |
| businessWindowMatches | 18 |
| createdEntries | 18 |
| updatedEntries | 0 |
| existingEntries | 0 |
| officialSnapshotId | 16 |

Sporttery 与北京单场请求不计入 API-Football quota。

## 4. OfficialMarketEntry 数量

- JINGCAI：3
- BEIDAN：18
- 总 Entry：21
- 同一 canonical Match 重叠：0（同步官方 feed 后、Matcher 前没有已匹配 Match）

赛事市场身份只来自 `OfficialMarketEntry.marketType`，没有按联赛或球队推断。

## 5. unique 赛事

当前业务日 unique official matches：21。未匹配阶段按“开赛时间 + 官方主队 + 官方客队”稳定标识；没有把不同比赛强制合并。

## 6. API fixture 同步

仅在官方赛事数量大于 0 后，通过现有 `POST /admin/sync/matches` exact-date 路径执行：

- requestedDates：`2026-08-10`、`2026-08-11`
- requestedDatesCompleted：2/2
- requestedDatesMissing：0
- 08-10 API count：221
- 08-11 API count：120
- mergedUniqueCount：341
- businessWindowCount：112
- createdCount：1
- updatedCount：111
- persistedWindowCount：113
- resultStatus：SUCCESS

没有逐 fixture 请求。

## 7. fixture request cost

API-Football fixturesRequestCost：2。对应两个自然日各一次 `/fixtures?date=` 请求；没有额外逐场 fixture 请求。

## 8. Match 数量

当前业务窗口 canonical API-Football Match：113。API 本轮业务窗口结果为 112；数据库窗口多出的 1 条为既有 canonical Match，现有同步规则禁止删除历史 Match。

## 9. Matcher 结果

冻结的 Official Match Matcher 2.0 仅针对 `businessDate=2026-08-10` 重新执行：

| 指标 | 值 |
| --- | ---: |
| officialEntries | 21 |
| matchedEntries | 0 |
| unmatchedEntries | 21 |
| ambiguousEntries | 0 |
| matchRate | 0% |

21/21 的诊断原因均为：`TEAM_IDENTITY_MISSING: 时间候选存在，但主客队identity未同时确认`。

本轮没有修改 Team Identity、Alias、置信度、时间阈值、主客方向或联赛消歧规则。

## 10. Integrity 结果

真实调用：`GET /data-center/official-match-integrity?date=2026-08-10`。

| 指标 | 值 |
| --- | ---: |
| officialEntries | 21 |
| matchedEntries | 0 |
| staleMatchReferences | 0 |
| missingDataSources | 0 |
| fixtureConflicts | 0 |
| problems | 0 |

Integrity 为 PASS。由于没有已匹配引用，该结果表示“无错误引用”，不表示 Matcher 已完成。

## 11. 状态分布

以当前官方 unique 赛事及其 canonical Match 关联统计：

| 状态 | 数量 |
| --- | ---: |
| SCHEDULED | 0 |
| LIVE | 0 |
| FINISHED | 0 |
| POSTPONED | 0 |
| CANCELLED | 0 |
| MATCH_MISSING（未建立关联） | 21 |

比赛状态没有被人工修改。

## 12. SCHEDULED 数量

未来仍未开赛且已匹配 fixture 的 SCHEDULED 数量：0。

## 13. Planner 结果

使用真实时间 `2026-08-10T12:33:34.383Z` 调用 `POST /admin/odds-v2/prematch/plan`：

| 指标 | 值 |
| --- | ---: |
| officialUniqueMatches | 21 |
| matchedMatches | 0 |
| scheduledCandidates | 0 |
| plannedRequests | 0 |
| expectedRequestCost | 0 |

Planner skips：`unmatched=21`，其余 `notDue/tooEarly/alreadyCaptured/noFixture/terminalStatus/budgetGuard/limitReached` 均为 0。前 10 个 Plan Item 为空。

阻塞分类：`NO_MATCHED_FIXTURES`。没有绕过 Planner。

## 14. 单场 Canary

未执行。Planner 没有合法 Plan Item，因此正式 Worker 链路不能开始。`/odds?fixture=` 请求为 0。

## 15. 五场 Canary

未执行。单场 Canary 未通过是扩大到最多 5 场的硬前置条件。

## 16. Bookmaker 覆盖

本轮没有真实赔率响应，未新增 Bet365、Pinnacle、SBO 或 Betfair。没有静态预写博彩公司。

## 17. 三市场覆盖

MATCH_WINNER、ASIAN_HANDICAP、OVER_UNDER：本轮均未采集，状态为 `NOT_EXECUTED_NO_MATCHED_FIXTURES`。

## 18. raw 核对

真实 raw -> Adapter -> OddsSnapshotV2 -> OddsSelectionV2 -> OddsLatestV2 -> HTTP DTO -> OddsCenter 样本：0 组。要求的 5/5 逐值核对未执行，不能宣告 PASS。

## 19. 亚洲盘核对

未执行。没有真实 ASIAN_HANDICAP raw 数据，不能验证正负方向、lineRaw、lineValue、lineKey、HOME/AWAY。

## 20. 大小球核对

未执行。没有真实 OVER_UNDER raw 数据，不能验证 OVER/UNDER 与多 line 独立性。

## 21. 数据库变化

- OfficialMarketEntry：新增 21（竞彩 3、北单 18）；
- OfficialMarketSnapshot：新增 2（各官方源一次）；
- Match Sync：created 1、updated 111；
- BOOKMAKER Snapshot/Selection/Latest/Cursor：无新增；
- 未手工创建 Match，未修改 Match 时间或状态；
- 未修改 Prisma schema/migration。

## 22. UI 展示

Canary 未写入真实 BOOKMAKER 数据，因此欧赔监控、亚盘监控、大小球分析没有可验收的新数据。Odds UI 未修改，也没有用模拟数据填充。

## 23. Odds request cost

API-Football oddsRequestCost：0。

## 24. total API request cost

- fixturesRequestCost：2
- oddsRequestCost：0
- totalApiFootballRequestCost：2

额度探测 `/status` 单独记录，不计为 fixtures 或 odds 业务请求；Sporttery/Beidan 不计入 API-Football quota。

## 25. Quota before/after

同步前配额：

- dailyLimit：7500
- dailyRemaining：7489
- remainingRatio：99.85%
- minuteLimit：300
- minuteRemaining：299

fixtures 同步后探测：

- dailyLimit：7500
- dailyRemaining：7489
- remainingRatio：99.85%
- minuteLimit：300
- minuteRemaining：297

日额度响应未变化，但分钟剩余量减少 2，与两个 fixtures 日期请求一致。

## 26. Scheduler 状态

根接口实测：

```json
{
  "externalSchedulersDisabled": true,
  "sportterySchedulerDisabled": true
}
```

Match Cron、LIVE_STATUS Cron、Legacy Odds Cron、PREMATCH Cron、LIVE Odds Cron 均未开启。

## 27. 最终结论

当前业务日官方赛事已真实恢复，双自然日 fixtures 同步成功，Integrity PASS；但冻结 Matcher 因当前 21 场球队 identity 未确认而得到 0/21，Planner 因 `NO_MATCHED_FIXTURES` 返回 0。按照不可绕过 Matcher/Planner 的规则停止，未产生赔率外部请求或 BOOKMAKER 写入。

最终结论：`PREMATCH_WORKER_CANARY_NOT_APPROVED`。

后续如需继续，应单独确认是否进入当前业务日 Team Identity 补全阶段；本轮没有做该修改。即使后续 Canary PASS，仍不得自动开启 PREMATCH Cron。

## 本轮新增验收文件

- `backend/scripts/phase3-6a-sync-current-official.ts`
- `backend/scripts/phase3-6a-match-integrity.ts`
- `docs/odds-v2-phase3-6a-current-day-recovery-canary.md`
