# Odds V2 Phase 2.5：NO_FIXTURE 完整性修复与 PREMATCH Worker 事务语义

验收日期：2026-08-09（Asia/Shanghai）  
业务日：2026-08-08  
结果：`PASS`  
边界：本阶段没有实现 PREMATCH Writer/Worker，没有调用 `/odds`，没有写 BOOKMAKER Snapshot，没有修改赔率 UI、LIVE Odds 或 AI。

## 1. 12 个 NO_FIXTURE 完整清单

审计发现口径需要校正：这是 **12 个唯一 fixture、13 条 OfficialMarketEntry**，因为 fixture `1494237` 同时具有竞彩和北单身份。以下表格保留修复前旧 matchId，并列出修复后的 canonical Match/DataSource。

| Entry.id | 市场 | 官方编号 | 日期 | 联赛 | 主队 | 客队 | 官方 kickoff UTC | 状态 | 旧 matchId | fixtureId | 置信度 | matchReason | matchedAt UTC | 新 Match/DataSource |
|---:|---|---|---|---|---|---|---|---|---:|---|---:|---|---|---|
| 97 | BEIDAN | 26083-0124-B104202 | 2026-08-08 | 奥甲 | 格拉茨AK | 奥地利卢斯特瑙 | 2026-08-08 14:55 | MATCHED | 1203 | 1561901 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; AUSTRIA_1 | 12:23:15.655 | 2770 / DS 9600 |
| 98 | BEIDAN | 26083-0125-B108465 | 2026-08-08 | 捷克甲 | 兹林 | 波希米亚人1905 | 2026-08-08 14:55 | MATCHED | 1195 | 1559984 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; CZECH_1 | 12:23:16.847 | 2762 / DS 9592 |
| 99 | BEIDAN | 26083-0126-B108464 | 2026-08-08 | 捷克甲 | 特普利采 | 比尔森胜利 | 2026-08-08 14:55 | MATCHED | 1194 | 1559983 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; CZECH_1 | 12:23:17.959 | 2761 / DS 9591 |
| 100 | BEIDAN | 26083-0127-B52499 | 2026-08-08 | 瑞典甲 | 北雪平 | 布莱格 | 2026-08-08 14:55 | MATCHED | 1175 | 1497653 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; SWEDEN_2 | 12:23:19.045 | 2742 / DS 9572 |
| 101 | BEIDAN | 26083-0128-B53038 | 2026-08-08 | 芬甲 | 卡帕 | EIF埃克奈斯 | 2026-08-08 14:55 | MATCHED | 1176 | 1504279 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; FINLAND_2 | 12:23:20.202 | 2743 / DS 9573 |
| 102 | BEIDAN | 26083-0129-B53039 | 2026-08-08 | 芬甲 | 塞伊奈约基学院 | PK-35 | 2026-08-08 14:55 | MATCHED | 1177 | 1504280 | 95 | HOME=VERIFIED_ALIAS; AWAY=EXACT_ID; TIME=5m; FINLAND_2 | 12:23:21.397 | 2744 / DS 9574 |
| 103 | BEIDAN | 26083-0130-B52709 | 2026-08-08 | 瑞典超 | 米亚尔比 | 埃尔夫斯堡 | 2026-08-08 15:25 | MATCHED | 1278 | 1494237 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; SWEDEN_1 | 12:23:22.842 | 2846 / DS 9676 |
| 104 | BEIDAN | 26083-0131-B105153 | 2026-08-08 | 罗甲 | 康斯坦察法鲁尔 | 奇克塞雷达 | 2026-08-08 15:25 | MATCHED | 1289 | 1565209 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; ROMANIA_1 | 12:23:24.242 | 2857 / DS 9687 |
| 105 | BEIDAN | 26083-0132-B99557 | 2026-08-08 | 波兰甲 | 什切青波贡 | 卢布林莫托 | 2026-08-08 15:25 | MATCHED | 1283 | 1553123 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; POLAND_1 | 12:23:25.658 | 2851 / DS 9681 |
| 106 | BEIDAN | 26083-0133-B105379 | 2026-08-08 | 奥乙 | 奥地利萨尔茨堡 | 第一维也纳 | 2026-08-08 15:25 | MATCHED | 1290 | 1567869 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; AUSTRIA_2 | 12:23:27.014 | 2858 / DS 9688 |
| 107 | BEIDAN | 26083-0134-B105381 | 2026-08-08 | 奥乙 | 格拉茨风暴二队 | FAC维也纳 | 2026-08-08 15:25 | MATCHED | 1292 | 1567875 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; AUSTRIA_2 | 12:23:28.370 | 2860 / DS 9690 |
| 108 | BEIDAN | 26083-0135-B105382 | 2026-08-08 | 奥乙 | 黑白布雷根茨 | 卡普芬贝格 | 2026-08-08 15:25 | MATCHED | 1291 | 1567870 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=5m; AUSTRIA_2 | 12:23:29.777 | 2859 / DS 9689 |
| 48 | JINGCAI | 周六014 | 2026-08-08 | 瑞典超级联赛 | 米亚尔比 | 埃尔夫斯堡 | 2026-08-08 15:30 | MATCHED | 1278 | 1494237 | 95 | HOME=VERIFIED_ALIAS; AWAY=VERIFIED_ALIAS; TIME=0m; SWEDEN_1 | 12:24:20.940 | 2846 / DS 9676 |

所有 matchedAt 均为 `2026-08-08T...Z`。表中 matchReason 是原始字段的等价压缩展示；完整值仍保存在数据库和修复脚本输出中。

## 2. 每场 DataSource 状态

修复前 12/12 fixture 均找不到 `DataSource.externalId=matchedFixtureId`，旧 matchId 下也没有 DataSource。分类为：A=0、B=0、C（DataSource 也不存在）=12、D=0。恢复后 12/12 fixture 各有且只有一个 `API Football` DataSource，并分别指向表中的新 Match；fixture `1494237` 的一个 DataSource 被竞彩和北单两条 Entry 正确共享。

## 3. 是否存在新 Match

修复前不存在替代 Match，因此不是 `STALE_MATCH_REFERENCE` 或 `DATASOURCE_REBOUND` 的简单重绑场景。运行现有 exact-date Match Sync 后，API-Football 用真实 `/fixtures` payload 恢复了 12 个 canonical Match，ID 为 2742、2743、2744、2761、2762、2770、2846、2851、2857、2858、2859、2860；全部状态为 FINISHED。没有手工构造 Match。

## 4. 根因

旧 `SyncMatchService.run()` 在非 exact 同步开头执行：删除北京时间当前自然日 00:00 以前、状态仍为 SCHEDULED/POSTPONED/CANCELLED 的 API Match。12 场都在北京时间 22:55–23:30 开赛；由于状态同步额度/时序滞后，次日同步时仍是 SCHEDULED，于是被当作旧缓存物理删除。DataSource 的 FK 是 ON DELETE CASCADE，因此同时消失；OfficialMarketEntry.matchId 当时没有 FK，因此保留了悬空整数。

`2026-08-09T03:15:37Z` 的 Match Sync 日志显示新业务日同步创建 576 场、更新 1 场，与危险清理发生的生命周期阶段一致。根因不是 Matcher，也不是 Odds Planner。

## 5. 根因分类

12 个唯一 fixture 全部分类为 `SYNC_LIFECYCLE_BUG`。未使用 UNKNOWN。修复前从单条结果看是悬空 reference，但因为 DataSource 同时随 Match 消失且没有替代 Match，最终根因不是 `STALE_MATCH_REFERENCE`，而是同步生命周期物理清理。

## 6. Match 删除路径审计

- 正式 Service：仅旧 `SyncMatchService` 存在全局 Match cleanup，已移除。
- `prisma/seed.ts`：开发 seed 会全量 `match.deleteMany()`；新 RESTRICT FK 会在存在 OfficialMarketEntry 引用时阻止它静默破坏数据。
- `verify-jingcai-window.ts`：只删除 `__TIME_WINDOW_TEST__` 前缀的临时 Match，不触及业务比赛。
- 其他 verify/audit/odds/planner/live 脚本：没有删除 Match。
- OfficialMatchService 删除的是 JingcaiMatch/BeidanMatch 关系行，不是 Match。
- migrations：没有 DROP/TRUNCATE Match 数据路径。

## 7. 外键审计

修复前 PostgreSQL 中 OfficialMarketEntry.matchId **没有任何 FK**；Prisma schema 也只是裸 `Int?`。DataSource.matchId 则是 `ON DELETE CASCADE`，所以 Match 可消失、DataSource 自动消失、Entry 却留下旧 ID。

修复后 migration `20260809085000_official_match_reference_integrity` 已应用，数据库真实约束为：

```text
FOREIGN KEY (matchId) REFERENCES Match(id)
ON UPDATE CASCADE ON DELETE RESTRICT
```

Prisma 也增加双向 relation。24 个 migration 全部 applied，schema up to date。

## 8. 验收脚本审计

`verify-business-day-sync` 和 `verify-matcher-v2` 会重新运行 Matcher/读取 Match，但不删除 Match；`verify-live-sync-v2` 只读数据库并进行少量状态核对；`verify-stale-live-protection` 仅操作其明确测试状态；Odds Preview/Phase 1/Planner 脚本不删除 Match；Phase 1 数据库约束测试在事务中主动回滚。没有发现“恢复 Entry 但未恢复 Match”的测试清理路径。本次损坏由正式同步 cleanup 造成，不归类为 TEST_CLEANUP_DAMAGE。

## 9. 修复方式

1. 移除 SyncMatchService 基于自然日和滞后状态的物理 Match 删除。
2. 用现有 exact-date API-Football Match Sync 恢复业务日 canonical Match/DataSource；只请求两个 fixture 日期页，没有调用 `/odds`。
3. 对 13 条 Entry 逐场验证 fixture 唯一、主客 identity、反向 identity、时间差和联赛 identity。
4. 仅在 13/13 `safeToRebind=true` 后，在一个事务中更新 OfficialMarketEntry.matchId。
5. 加入数据库 ON DELETE RESTRICT 与持续 integrity audit。

exact-date 恢复同步结果：请求日期 2026-08-08、2026-08-09；两次 `/fixtures` 请求成功；业务窗口返回 1,217 场，创建 603、更新 614。该数量是 API 当前响应，不是硬编码，也不改变官方赛事身份。

## 10. 修复前 NO_FIXTURE 数量

13 条 MATCHED Entry 引用失效，对应 12 个唯一 fixture。Planner 按唯一比赛口径为 `NO_FIXTURE=12`。

## 11. 修复后 NO_FIXTURE 数量

`NO_FIXTURE=0`。154 条 Entry 中 150 条 MATCHED Entry 全部拥有有效 Match，去重后 126/126 matched fixture 可解析；剩余 4 场仍为真实 UNMATCHED，没有强绑。

## 12. integrity 接口

新增只读接口：

```text
GET /data-center/official-match-integrity?date=2026-08-08
```

HTTP 实测返回：

```json
{
  "officialEntries": 154,
  "matchedEntries": 150,
  "validMatchReferences": 150,
  "staleMatchReferences": 0,
  "missingDataSources": 0,
  "fixtureConflicts": 0,
  "problems": []
}
```

问题项结构为 officialEntryId、officialCode、matchId、fixtureId、problemType。

## 13. 生命周期保护

三层最小保护已经建立：同步不再物理清除历史 Match；数据库 FK RESTRICT 阻止被官方身份引用的 Match 删除；Official Market full/Jingcai Sync 与 Match Sync 完成后运行轻量 audit。发现问题时写 `SyncLog(type=OFFICIAL_MATCH_INTEGRITY_WARNING)`，因为现有 SyncStatus 没有 WARNING 枚举，状态保留 SUCCESS，但 message 明确 `severity=WARNING`，failedCount 为问题数。审计绝不自动解除绑定。

## 14. 修复后 Planner Dry Run

历史业务日从北京时间 10:00 到次日 10:00、每 5 分钟模拟。结果：officialUnique=130、matched=126、validMatch=126、NO_FIXTURE=0、UNMATCHED=4。历史状态还原规则与 Phase 2 相同：模拟时刻早于 kickoff 时按当时 SCHEDULED 计算，不篡改数据库 Match.status。

## 15. plannedRequests

修复前 586，修复后 658，自然增加 72。`658 <= 126 × 6 = 756`，没有超上限。

## 16. duplicateNode

`duplicateNodeCount=0`。658 个 fixtureId:dueNode 全部唯一。

## 17. PREMATCH budget 使用

`658 / 1200 = 54.83%`，剩余 542。全天模拟没有 BUDGET_GUARD 或 LIMIT_REACHED 跳过。

## 18. Pro 全站预算

| 模块 | 日估算 |
|---|---:|
| Match Sync | 12 |
| Live Status | 1,500 |
| PREMATCH（修复后 Dry Run） | 658 |
| 未来 LIVE Odds | 380 |
| Detail Data | 600 |
| 合计 | 3,150 |

`3150 / 7500 = 42.00%`，低于 60%，结论仍为 `PRO_SUFFICIENT`。当前真实 quota 曾低至 74，因此正式 Worker 仍必须服从实时 BudgetGuard，而不能只看套餐理论容量。

## 19. Worker 状态机

冻结状态：`PLANNED -> REQUESTING -> SOURCE_SUCCESS -> PARSED -> PERSISTED -> COMMITTED`。任何阶段失败进入 `FAILED`。PERSISTED 是数据库事务内状态，不对其他事务表示成功；只有事务提交后的 COMMITTED 才代表 dueNode 成功完成。

已增加纯类型/常量文件 `prematch-worker-semantics.ts`，没有 Worker、HTTP client 或 Writer 实现。

## 20. Cursor node 提交规则

只有 API 请求成功、Adapter 成功、数据库赔率写入成功、Latest 成功，并且包含 Cursor 的同一事务提交成功，才能写 `nodeDisposition=NODE_COMMITTED`。REQUESTING/SOURCE_SUCCESS/PARSED/PERSISTED 均不能把节点标为完成。

Planner Log 的 PLANNED 节点现在属于 pending，防止计划重复，但不再被误认为 captured/committed。Cursor JSON 只有 `NODE_COMMITTED` 或 `NO_ODDS_OBSERVED` 会阻止当前节点再次规划；普通失败不会伪装成功。

## 21. Retry 规则

| 场景 | 分类 | 自动重试 | 提交 node |
|---|---|---|---|
| 网络 timeout | RETRYABLE | 有界退避 | 否 |
| 5xx | RETRYABLE | 有界退避 | 否 |
| 429 | BUDGET_BLOCKED/RATE_LIMIT | 等窗口/额度恢复 | 否 |
| LIMIT_REACHED | BUDGET_BLOCKED | 当日停止 | 否 |
| 401/403 | NON_RETRYABLE_CONFIG | 修复配置后人工恢复 | 否 |
| API 成功但空赔率 | SOURCE_NO_ODDS | 当前 node 不重试 | 否 |
| fixture 不存在 | NON_RETRYABLE | 先修 Match/fixture identity | 否 |
| Adapter parse error | NON_RETRYABLE | 修复映射后重放原始响应 | 否 |
| DB transaction 失败 | RETRYABLE | 整个事务重试 | 否 |
| Snapshot 阶段成功、Latest 失败 | DATABASE_TRANSACTION_FAILED | 整体回滚重试 | 否 |

## 22. NO_ODDS 规则

HTTP/API 成功但 Provider 没有赔率是 `REQUEST_SUCCESS_NO_ODDS`，不是 REQUEST_FAILED。Cursor 建议记录：state=FAILED、failureKind=SOURCE_NO_ODDS、nodeDisposition=NO_ODDS_OBSERVED、retryable=false、node 和 observedAt；可同时推进 lastRequestedAt/lastSuccessfulAt，但不写 NODE_COMMITTED、不制造 Snapshot/Selection/Latest。Planner 不再重复当前 node，到下一有效 node 再观察。

## 23. Transaction 边界

未来单 fixture 的 Bookmaker upsert、MarketDefinition upsert、Snapshot+Selections、Latest advance、Cursor NODE_COMMITTED 应在同一个 Prisma transaction。最低不可拆分边界是 Snapshot、Selections、Latest、Cursor commit。若 Latest 或 Cursor 失败，Snapshot/Selections 必须一起回滚，数据库外部不能观察到 PERSISTED 半成品。

## 24. 幂等规则

请求成功且 payload 与上一 Snapshot 相同：createdSnapshots=0，但在同一事务中推进 OddsLatest.lastSeenAt，并把本 dueNode 写为 NODE_COMMITTED。这表示节点成功观察了真实源，与网络/解析/数据库失败严格区分。不同 payload 才创建新 Snapshot/Selections 并更新 Latest。

## 25. Planner / Worker 职责

Planner 唯一负责候选、到期节点、优先级、BudgetGuard 和 Plan Item；Worker 只消费已批准 Plan，不扫描 OfficialMarketEntry、不自定时间、不改变优先级。正式流程冻结为：Planner → Plan Item → BudgetGuard → API request → Adapter → 4 bookmaker/3 market/primary line filter → 原子事务 → COMMITTED。

## 26. externalRequests 必须为 0

修复后的 Planner 全业务日 Dry Run：`externalRequests=0`。本阶段没有任何 `/odds` 请求。canonical Match 恢复单独使用现有 Match Sync 的 2 次 `/fixtures?date=`，不属于 Odds Planner/Worker 请求，并已在第 9 节单独披露。

## 27. BOOKMAKER Snapshot 必须为 0

修复和 Dry Run 前后 `BookmakerV2=0`、`OddsSnapshotV2(sourceType=BOOKMAKER)=0`。没有提前 upsert Bet365/Pinnacle/SBO/Betfair。

## 28. Sporttery 数据未受影响证明

修复前后均为 SPORTTERY Snapshot 86、OddsLatest 84。repair、FK migration、integrity audit 和 Planner Dry Run 均未清理、重建或回滚 Sporttery 数据。

## 29. Build

- NestJS build：PASS
- Next.js build：PASS
- Backend TypeScript：PASS
- Frontend TypeScript：PASS
- Prisma validate：PASS
- Prisma migrate deploy/status：PASS，24 migrations applied
- `git diff --check`：PASS

## 30. 是否批准进入 PREMATCH Worker

数据完整性阻断已经解除，NO_FIXTURE 从 12 降为 0；Planner 658 次仍满足节点与预算上限；事务、幂等、失败和 NO_ODDS 语义已经冻结。因此技术前置条件已满足，建议状态为：`READY_FOR_EXPLICIT_WORKER_APPROVAL`。

本报告不等于自动上线批准。本阶段按要求停止，未实现 Worker；需要用户下一步明确确认后，才可开发 PREMATCH Worker。
