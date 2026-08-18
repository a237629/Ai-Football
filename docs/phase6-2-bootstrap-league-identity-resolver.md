# Phase 6.2 Bootstrap League Identity Safe Resolver 验收报告

业务日期：`2026-08-11`  
结论：`BOOTSTRAP_LEAGUE_IDENTITY_RESOLVER_PASS`  
Phase 6 总状态：`DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`

## 1. 当前 6 条 LEAGUE_CONFLICT 基线

| Entry | 市场 | 官方编号 | 官方联赛 | 对阵 | 开赛 UTC | 原 Matcher 原因 |
|---:|---|---|---|---|---|---|
| 1127 | JINGCAI | 周二002 | 欧洲冠军联赛 | 阿拉木图凯拉特 vs 索菲亚列夫斯基 | 15:00 | TEAM_IDENTITY_MISSING |
| 1129 | JINGCAI | 周二004 | 欧洲冠军联赛 | 萨巴赫 vs 奥胡斯 | 16:00 | TEAM_IDENTITY_MISSING |
| 1132 | JINGCAI | 周二006 | 欧洲冠军联赛 | 采列 vs 亚拉腊 | 18:15 | TEAM_IDENTITY_MISSING |
| 1146 | BEIDAN | 26084-0011-B110534 | 阿职联 | 塔勒瑞斯 vs 拉努斯 | 22:00 | TEAM_IDENTITY_MISSING |
| 1147 | BEIDAN | 26084-0012-B97412 | 解放者杯 | 拉普拉塔大学生 vs 天主教大学 | 22:00 | TEAM_IDENTITY_MISSING |
| 1148 | BEIDAN | 26084-0013-B97438 | 南俱杯 | 玻利瓦尔 vs 圣保罗 | 22:00 | TEAM_IDENTITY_MISSING |

Phase 6.1 的 `LEAGUE_CONFLICT` 是 Resolver 诊断分类，不是 Frozen Matcher 的最终拒绝文案。本阶段重新逐候选核验后确认：6 条目标本身在写 League identity 前均没有 HOME、AWAY 同时 verified，因此没有使用目标赛事自身进行强制映射。

## 2. 六条 Team Identity 状态

Dry Run 时六条均为 `verifiedDirectCandidateCount=0`。League mapping 应用后，周二002在唯一同联赛候选上安全生成 2 个 TeamAlias 与 2 个 TeamDataSource，之后 HOME/AWAY 均为 `VERIFIED_ALIAS`；其余五条仍不足，未强绑。

## 3. Candidate leagues

所有候选都来自本地 `Match + Team + DataSource`，窗口固定为官方时间 `±30 分钟`。完整逐 fixture 字段由只读接口 `GET /admin/bootstrap/league-mapping-review` 和验证脚本 `backend/scripts/verify-phase6-2-league-resolver.cjs` 输出。`Match` 当前未持久化 season，因此 `apiSeason=null` 且明确返回 `NOT_STORED_IN_LOCAL_MATCH_MODEL`。

| 官方编号 | 全部候选数 | 与官方联赛 identity 相关的本地候选 |
|---|---:|---|
| 周二002 | 13 | `match 3028 / fixture 1607170 / league 2 / UEFA Champions League / Kairat Almaty vs Levski Sofia / 0m` |
| 周二004 | 25 | league 2 共 2 条：`1598827 Bodo/Glimt vs Union St. Gilloise`、`1607172 Sabah FA vs Aarhus`，均 0m |
| 周二006 | 99 | league 2 共 4 条：`1607169`(-15m)、`1605371`(0m)、`1607173`(0m)、`1607174`(+15m) |
| 北单0011 | 8 | 无已验证的阿职联候选；窗口内是 league 712/13/11/906/742/72 |
| 北单0012 | 8 | `match 3197 / fixture 1547760 / league 13 / Fluminense vs Independ. Rivadavia / 0m`，球队与官方对阵不一致 |
| 北单0013 | 8 | `match 3198 / fixture 1607648 / league 11 / Boca Juniors vs Deportivo Recoleta / 0m`，球队与官方对阵不一致 |

## 4. Existing LeagueMapping

现有 `LeagueMapping` 与 `LeagueTranslation` 继续作为兼容证据。审计发现 `LeagueMapping.leagueId @unique` 无法表达同一 API competition 的多个官方中文名称，例如 league 2 已有别名时无法再保存“欧洲冠军联赛”。因此只在该表达能力不足处增加最小 `OfficialLeagueIdentity`，没有创建第二套翻译系统。

## 5. Competition stage

本地 `Match` 没有 season/round/stage 字段，无法从真实本地结构判断主赛、资格赛或分组赛。本阶段禁止字符串模糊推断，结果标记为 `NOT_AVAILABLE_LOCAL_MODEL`。显式资格赛名称若与 provider 显式资格赛名称不一致会返回 `COMPETITION_STAGE_CONFLICT`；本轮 `stageConflicts=0`。

## 6. Conflict 分类

本轮分类包括：`TEAM_IDENTITY_NOT_VERIFIED`、`MULTIPLE_VERIFIED_LINEUPS`、`PROVIDER_LEAGUE_NOT_UNIQUE`、`HOME_AWAY_REVERSED`、`LEAGUE_MAPPING_CONFLICT`、`COMPETITION_STAGE_CONFLICT`、`NO_LOCAL_FIXTURE_WITHIN_30_MINUTES`。本轮实际发生的阻断是球队不足、同联赛多候选和已验证球队别名与候选球队冲突。

## 7. SAFE 规则

写入必须具备：HOME/AWAY verified、角色不反转、时间在 ±30 分钟、对阵唯一、provider league 唯一、官方联赛没有已验证冲突、同一官方联赛不会指向多个 provider competition。也允许同业务日已经 MATCHED 的其他官方赛事作为独立证据，但其双方仍必须 verified、角色正确、时间合规。禁止 contains、startsWith、字符串相似度和 LLM 猜测作为写入依据。

## 8. Dry Run

首次 Dry Run：`officialEntries=6`、`officialUniqueLeagues=4`、`safeMappings=3`、`manualReview=1`、`conflicts=0`、`stageConflicts=0`、`noCandidate=0`、`externalApiRequests=0`。增长保护：动态上限 `ceil(4 × 0.75)=3`，提议 3，状态 `PASS`。

## 9. New mappings

创建 3 条 verified `OfficialLeagueIdentity`：

- `欧洲冠军联赛 → API_FOOTBALL league 2 / UEFA Champions League`，5 条已匹配赛事证据。
- `解放者杯 → API_FOOTBALL league 13 / CONMEBOL Libertadores`，1 条已匹配赛事证据。
- `南俱杯 → API_FOOTBALL league 11 / CONMEBOL Sudamericana`，1 条已匹配赛事证据。

每条保存 official 原名、normalized official 名、provider、provider/canonical leagueId、verified、evidenceType 和完整证据 JSON。

## 10. Conflicts

写入前、事务内重检及写入后均为 `conflicts=0`。若已验证 official identity 指向其他 providerLeagueId，Resolver 返回 `LEAGUE_MAPPING_CONFLICT` 并拒绝覆盖。

## 11. Stage conflicts

`stageConflicts=0`。未通过缺失字段猜测 qualification/main stage。

## 12. Manual review

联赛层面唯一必须人工复核的是阿职联：目标球队尚未 verified，且同业务日没有可复用的已验证阿职联比赛证据。其余最终未匹配赛事虽然联赛已确认，但球队或候选唯一性仍不足，继续由 Team Resolver 标记人工复核。

## 13. Team Resolver rerun

首次重跑结果：`aliasesCreated=2`、`providerMappingsCreated=2`、`conflicts=0`、`externalApiRequests=0`。创建内容仅用于周二002的 Kairat Almaty 与 Levski Sofia。第二次重跑为 0/0，证明幂等。

## 14. Matcher before

`officialEntries=23`、`matchedEntries=17`、`unmatchedEntries=6`、`ambiguousEntries=0`、entry match rate `73.91%`。

## 15. Matcher after

Frozen Matcher 未改动。重跑后：`officialEntries=23`、`matchedEntries=18`、`unmatchedEntries=5`、`ambiguousEntries=0`、entry match rate `78.26%`。

## 16. Unique coverage

唯一官方赛事覆盖从 `10/16 = 62.50%` 提升至 `11/16 = 68.75%`。`matchQuality` 仍为 `PARTIAL`，符合剩余未匹配事实。

## 17. 六条逐项结果

| 编号 | 结果 | 原因 |
|---|---|---|
| 周二002 | MATCHED | 联赛 2 已验证；唯一同联赛候选；生成安全球队 identity；fixture `1607170`，confidence 95 |
| 周二004 | MANUAL_REVIEW_REQUIRED | 同时存在 2 个 league 2 候选，禁止仅凭联赛绑定 |
| 周二006 | MANUAL_REVIEW_REQUIRED | 同时存在 4 个 league 2 候选，禁止仅凭联赛绑定 |
| 北单0011 | MANUAL_REVIEW_REQUIRED | 阿职联无已验证联赛证据，球队 identity 也不足 |
| 北单0012 | MANUAL_REVIEW_REQUIRED | 联赛 13 已确认，但窗口中该联赛 fixture 的球队为 Fluminense vs Independ. Rivadavia，与已验证官方球队 identity 冲突 |
| 北单0013 | MANUAL_REVIEW_REQUIRED | 联赛 11 已确认，但窗口中该联赛 fixture 的球队为 Boca Juniors vs Deportivo Recoleta，与已验证官方球队 identity 冲突 |

## 18. Jingcai/Beidan overlap

竞彩 `8/10` matched，北单 `10/13` matched；官方唯一赛事 16，竞彩/北单重叠 7，已匹配 canonical union 为 11。League Resolver 不参与 JINGCAI/BEIDAN 市场资格判断，也没有产生重复 Match。

## 19. Integrity

`officialEntries=23`、`matchedEntries=18`、`validMatchReferences=18`、`staleMatchReferences=0`、`missingDataSources=0`、`fixtureConflicts=0`。

## 20. Ready quality

状态接口返回 `matchCoverage={officialUniqueMatches:16, matchedUniqueMatches:11, unmatchedEntries:5, matchRate:0.7826, uniqueMatchRate:0.6875}`，`matchQuality=PARTIAL`。没有把部分覆盖伪装为 FULL。

## 21. Today 自动改善

周二002 已从“数据匹配中”自动切换为完整 fixture DTO：`matchId=3028`、`fixtureId=1607170`、中文球队名、`matched=true`、`matchConfidence=95`。前端没有增加例外或修改赔率 UI。

## 22. Bootstrap 集成

正式顺序已调整为：Official Sync → Fixture Sync → League Identity Safe Resolver → Team Identity Safe Resolver → Frozen Matcher → Integrity → BUSINESS_DAY_READY。`DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true`，原 10:15 slot 与既有补偿 slots 未修改。

## 23. Idempotency

第二次完整执行：`createdMappings=0`、`aliasesCreated=0`、`providerMappingsCreated=0`、Matcher 仍为 18/23、Integrity 仍为 0/0/0。

## 24. Growth guard

增长阈值按当前 unresolved 官方唯一联赛数动态计算为 `max(1, ceil(uniqueLeagues × 0.75))`。本轮 4 个唯一联赛允许最多 3 个新 identity；若超过则返回 `LEAGUE_IDENTITY_GROWTH_ANOMALY` 并停止全部自动写入。

## 25. API request cost

League audit、Dry Run、Apply、Team Resolver、Matcher、Integrity 全链路 `externalApiRequests=0`。服务进程状态 `externalApiRequestsSinceStart=0`；没有调用 `/fixtures`、`/leagues`、`/teams` 或 `/search`。

## 26. PREMATCH 保护

未修改 PREMATCH Planner、Worker、Cron、Cursor、Odds Contract 或 Odds UI。新增 Match 关联按现有 matched 规则自然进入后续 Planner。

## 27. Team Intelligence 保护

未修改 Standings Contract、Availability Contract 或 TeamDataSource Contract。League identity 只做比赛身份消歧和后续 canonical league 复用。

## 28. 2026-08-12 观察保持

没有创建 2026-08-12 假数据，没有清 Cursor，没有关闭服务。明日真实观察应记录 official count、newLeagueMappings、newAliases、newTeamDataSources、matchRate 与 Integrity；Phase 6 目前仍是 `DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`。

## 29. Build 与修改文件

验证结果：Backend Nest build PASS；Frontend Next.js build PASS；Backend `tsc --noEmit` PASS；Frontend `tsc --noEmit` PASS；`prisma validate` PASS；migration deploy PASS。运行验收：backend 3001 HTTP 200，frontend 3000 HTTP 200。

本阶段修改：

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260811122000_phase6_2_official_league_identity/migration.sql`
- `backend/src/modules/daily-bootstrap/bootstrap-league-identity-resolver.service.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.controller.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.module.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.service.ts`
- `backend/src/modules/team-identity/league-identity.service.ts`
- `backend/scripts/verify-phase6-2-league-resolver.cjs`
- `docs/phase6-2-bootstrap-league-identity-resolver.md`

## 30. 最终结论

League Resolver 已按严格证据规则完成；3 条映射安全落库；Matcher 覆盖进一步提升；Integrity PASS；API 成本为 0；重复运行幂等；Frozen Matcher 未修改。结论：`BOOTSTRAP_LEAGUE_IDENTITY_RESOLVER_PASS`。

Phase 6 总状态继续为：`DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`。
