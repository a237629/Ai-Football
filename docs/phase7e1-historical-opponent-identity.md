# Phase 7E.1 Historical Opponent Identity Closure

Business date: `2026-08-11`  
Final classification: `PHASE7E1_WAITING_FOR_BUDGET_RESET`

## 1. Raw Replay availability

`RAW_REPLAY_NOT_AVAILABLE`。SyncLog `1020`、`1021` 均无 `rawReplay` 字段；运行产物 `runtime-logs/phase7e-main-canary.json` 也不含 fixture payload。原 70 条 raw / 64 条去重 fixture 仅在进程内存 Map 中存在，进程结束后无法恢复。

## 2. Current TeamDataSource coverage

当前 16 支目标 canonical Team 中 14 支存在 verified `API_FOOTBALL` TeamDataSource，覆盖率 `14/16`。本阶段未降低标准、未制造映射。

## 3. Opponent external IDs

原始 opponent Provider Team ID 未持久化，55 条被拒 fixture 的 opponent external IDs 无法从统计日志恢复。禁止从队名反推 ID。

## 4. Existing provider mappings

复用规则保持为 `TeamDataSource(providerName, externalId)` 精确查询。数据库唯一约束与回归查询均确认没有重复 `(providerName, externalId)`。

## 5. New provider-backed Teams

本轮创建 `0`。下次完整 canary 中，缺少映射但带真实 Provider Team ID 的参与方将创建 distinct canonical Team，并立即写 verified TeamDataSource，`evidenceType=PROVIDER_FIXTURE_PARTICIPANT`。

## 6. Same-name safety

同名不绑定。若已有同名 Team 但没有该 Provider ID，使用 `<provider name> · API <providerTeamId>` 创建 distinct identity；不创建中文名或 verified 中文 alias。

## 7. Provider conflicts

本轮发现 `0` 个已持久化 Provider ID 唯一性冲突。数据库唯一约束继续作为最终并发保护；发生 P2002 时不按名称回退。

## 8. Merge review

未来同名 distinct identity 的 TeamDataSource evidence 会记录 `POSSIBLE_TEAM_MERGE_REVIEW existingTeamId=<id>`，只读审计，不执行自动 merge，也不开发 merge UI。

## 9. Growth guard

已增加纯函数回归：创建数不得大于本批 raw 中 distinct unknown providerTeamIds；缺失 providerTeamId 必须拒绝。测试覆盖相等边界和爆炸保护异常。

## 10. Current Gangwon/Gamba audit

Gangwon FC（Team `21165`）和 Gamba Osaka（Team `361`）均无 TeamDataSource、无 TeamAlias。当前 Match `3015` 仅有比赛级 API Football fixture `1567328`，本地没有该 fixture 的 HOME/AWAY providerTeamId payload。因此证据不足，维持 `14/16`，未执行 `SAFE_TEAM_DATASOURCE_CREATE`。

## 11. Historical local replay

未执行。原因是 `RAW_REPLAY_NOT_AVAILABLE`，而不是身份规则失败。按预算规则等待下一个 business-day 完整 canary。代码已改为未来 canary 将 64 类去重 raw payload 以 `rawReplay` / `API_FOOTBALL_RAW_FIXTURE_V1` 写入 SyncLog，供后续 0-request replay 使用。

## 12. Accepted fixtures

Phase 7E Main 已接受并创建 9 条；Phase 7E.1 本轮新增接受 `0`。

## 13. Rejected fixtures

Phase 7E Main 为 55；Phase 7E.1 无 raw，无法安全重判，故保持 55，不追求“清零”。

## 14. Match/DataSource persistence

本轮 created/updated Match 均为 `0`，created DataSource 为 `0`。现有总数 Match `2420`、DataSource `2420`。

## 15. Official market non-pollution

OfficialMarketEntry 保持 `222`，本轮创建 `0`；未创建 JINGCAI/BEIDAN alias 或官方市场记录。

## 16. Idempotency

由于无可重放 raw，两次本地审计均为只读且返回相同结论。Provider external-ID uniqueness 回归通过；未来 SyncLog raw 使用 fixture ID 去重来源。

## 17. Recent Form before

Phase 7E Main canary 前，14 支映射球队样本数为：`1,1,1,0,1,1,1,1,0,1,1,0,0,0`。当前 8 场中双方均 `>=3` 的比赛为 `0`。

## 18. Recent Form after

Phase 7E Main 的 9 条落库后样本数为：`3,1,2,1,3,3,2,2,1,2,1,1,1,1`。Phase 7E.1 未新增历史 Match，因此 before=after，当前 8 场双方均 `>=3` 仍为 `0`。

## 19. Look Ahead

冻结规则保持：`historicalFixture.kickoff < feature.generatedAt < currentFixture.kickoff`。未来 raw 落盘仍只收 `FINISHED` 且 kickoff 早于 generatedAt 的记录。

## 20. Poisson

未重算。没有新增真实 Form 数据，不允许为了 Combo 修改 lambda 或人工补值。

## 21. Feature V2

未生成新 snapshot。现有 immutable `MATCH_FEATURE_V2` IDs `57–64` 保留，Applicability V2 contract 未修改。

## 22. Completeness

现有 8 场为 `53, 59, 59, 59, 59, 59, 59, 60`，全部低于冻结门槛 `70`。没有因 UI 隐藏 Availability 而加分。

## 23. Confidence

现有 8 场为 `66, 60, 59, 60, 67, 66, 57, 56`。即使部分达到 60，也没有比赛同时达到 completeness `>=70`。

## 24. Sporttery Freshness

未进行 Combo 重评。最新本地 SPORTTERY_HAD/HHAD capturedAt 为 `2026-08-11T09:40:00.309Z`，阈值 600 秒；当前已 STALE。必须等待正常 Sporttery Scheduler，不修改 freshness 阈值。

## 25. Candidate Legs

Qualifying matches `0`，candidate legs `0`，HAD `0`，HHAD `0`。未运行不满足前置条件的 Combo 生成。

## 26. Conservative

未生成，原因是无 qualifying legs。

## 27. Balanced

未生成；没有为了 `2.40–3.50` 总赔率选择低质量 leg。

## 28. Aggressive

未生成，原因是无 qualifying legs。

## 29. First Real Combo

未产生。ComboPlan 总数保持 `0`，不能输出伪造的 ComboPlanId。

## 30. Locked Odds

无 Combo，故无 locked odds；未复用陈旧赔率冒充锁价。

## 31. Day1 NO_ACTION_LOCKED protection

PUBLIC TEN_X Challenge `1` 的 Day1 plan `1` 仍为 `NO_ACTION_LOCKED`：comboPlanId `null`、virtualStake `0`、balanceBefore/After `1000`。永久不回写。

## 32. Today Combo

未发布。Today Combo 与 Day1 Challenge 隔离规则保持。

## 33. Next Business Day readiness

下个 business-day 预算重置后才可运行完整 14-team canary。新 canary 会持久化 raw、使用 Provider ID 建 opponent identity，再进行 0-request local replay/idempotency 与 Feature/Combo 重评。

## 34. API request cost

Phase 7E Main 累计 `14/20`，剩余 `6`。Phase 7E.1 本轮新增 API-Football 请求 `0`；未消耗剩余 6 次，未突破硬预算。

## 35. Phase6 protection

未修改 70/60 门槛、Form 权重、Ensemble、Standings N/A 范围、Availability/Lineup contract、Provider、Scheduler、历史已存数据或 Phase 6 官方市场链路。

## 36. Build

PASS：backend build、backend tsc、frontend build、frontend tsc、Prisma validate、`test:phase7e1-identity`。前端 `http://localhost:3000` 返回 HTTP 200。

## 37. Final conclusion

`PHASE7E1_WAITING_FOR_BUDGET_RESET`

判定依据：raw 无法本地 replay，当前完整 14-team 请求需要超过剩余 6 次预算；按照硬规则停止。身份实现本身未发现冲突，但真实 opponent closure、历史 replay、Feature 重算及 Real Combo 必须等待下一 business-day 的完整数据采集。
