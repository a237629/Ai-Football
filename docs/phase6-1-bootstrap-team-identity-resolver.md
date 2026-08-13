# Phase 6.1 Bootstrap Team Identity Safe Resolver 报告

> 本阶段结论：`BOOTSTRAP_TEAM_IDENTITY_RESOLVER_PASS`。整个 Phase 6 仍保持 `DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`，必须等待 2026-08-12 真实新业务日自动全链路验收。

## 1. 当前 20 条 mappingRequired

应用前 Matcher 为 3/23，以下 20 条为 2026-08-11 的 `TEAM_IDENTITY_MISSING`。候选均来自已同步的本地 Match，查询窗口为冻结的 ±30 分钟。

| Entry | 市场/编号 | 联赛 | 官方主队 vs 客队 | UTC 开赛 | 本地候选数 | 初始分类 |
|---:|---|---|---|---|---:|---|
| 1136 | 北单 26084-0003-B52498 | 瑞典甲 | 赫尔辛堡 vs 韦纳穆 | 16:55 | 29 | OFFICIAL_ALIAS_MISSING |
| 1138 | 北单 26084-0004-A109860 | 欧冠资格 | 奈梅亨 vs 奥林匹亚科斯 | 17:25 | 37 | LEAGUE_CONFLICT |
| 1140 | 北单 26084-0005-A109870 | 欧冠资格 | 布拉迪斯拉发 vs 米亚尔比 | 18:10 | 31 | LEAGUE_CONFLICT |
| 1141 | 北单 26084-0006-A109978 | 欧冠资格 | 格拉茨风暴 vs 费内巴切 | 18:25 | 99 | LEAGUE_CONFLICT |
| 1142 | 北单 26084-0007-A109864 | 欧冠资格 | 里昂 vs 布拉格斯巴达 | 18:55 | 71 | LEAGUE_CONFLICT |
| 1143 | 北单 26084-0008-B97420 | 解放者杯 | 弗鲁米嫩塞 vs 里瓦达维亚独立 | 21:55 | 6 | LEAGUE_CONFLICT |
| 1144 | 北单 26084-0009-B97440 | 南俱杯 | 博卡青年 vs 雷科莱塔 | 21:55 | 6 | LEAGUE_CONFLICT |
| 1145 | 北单 26084-0010-B55048 | 巴西乙 | 阿瓦伊 vs 巴西雷加塔斯 | 22:00 | 8 | OFFICIAL_ALIAS_MISSING |
| 1146 | 北单 26084-0011-B110534 | 阿职联 | 塔勒瑞斯 vs 拉努斯 | 22:00 | 8 | LEAGUE_CONFLICT |
| 1147 | 北单 26084-0012-B97412 | 解放者杯 | 拉普拉塔大学生 vs 天主教大学 | 22:00 | 8 | LEAGUE_CONFLICT |
| 1148 | 北单 26084-0013-B97438 | 南俱杯 | 玻利瓦尔 vs 圣保罗 | 22:00 | 8 | LEAGUE_CONFLICT |
| 1127 | 竞彩 周二002 | 欧洲冠军联赛 | 阿拉木图凯拉特 vs 索菲亚列夫斯基 | 15:00 | 13 | LEAGUE_CONFLICT |
| 1128 | 竞彩 周二003 | 欧洲冠军联赛 | 博德闪耀 vs 圣吉尔联合 | 16:00 | 25 | LEAGUE_CONFLICT |
| 1129 | 竞彩 周二004 | 欧洲冠军联赛 | 萨巴赫 vs 奥胡斯 | 16:00 | 25 | LEAGUE_CONFLICT |
| 1130 | 竞彩 周二005 | 欧洲冠军联赛 | 奈梅亨 vs 奥林匹亚科斯 | 17:30 | 64 | LEAGUE_CONFLICT |
| 1132 | 竞彩 周二006 | 欧洲冠军联赛 | 采列 vs 亚拉腊 | 18:15 | 99 | LEAGUE_CONFLICT |
| 1133 | 竞彩 周二007 | 欧洲冠军联赛 | 布拉迪斯拉发 vs 米亚尔比 | 18:15 | 99 | LEAGUE_CONFLICT |
| 1135 | 竞彩 周二008 | 欧洲冠军联赛 | 格拉茨风暴 vs 费内巴切 | 18:30 | 100 | LEAGUE_CONFLICT |
| 1137 | 竞彩 周二009 | 欧洲冠军联赛 | 里昂 vs 布拉格斯巴达 | 19:00 | 72 | LEAGUE_CONFLICT |
| 1139 | 竞彩 周二010 | 南美解放者杯 | 弗鲁米嫩塞 vs 里瓦达维亚独立 | 22:00 | 8 | LEAGUE_CONFLICT |

每个候选的 matchId、fixtureId、kickoff、timeDiff、HOME/AWAY canonical Team、API Team ID、TeamDataSource 状态和联赛证据可由只读接口完整查询：`GET /admin/bootstrap/team-mapping-review?businessDate=2026-08-11`。

## 2. 唯一官方球队数量

初始 20 条未匹配 Entry 共涉及 30 个 normalized 官方球队名。竞彩/北单重复对阵与同队多种中文名不会重复创建 provider identity。

## 3. 时间候选

只查询本地 Match 的 `[officialKickoff-30m, officialKickoff+30m]`。未调用 `/fixtures`、`/teams`、`/search`。候选按时间、Match ID 稳定排序。

## 4. TeamAlias 状态

Resolver 区分：唯一 verified Alias、未验证 Alias、跨 canonical Team 冲突、完全缺失。已存在 verified Alias 不覆盖；同一中文名称指向多个 canonical Team 时直接 `ALIAS_CONFLICT`。

## 5. TeamDataSource 状态

TeamDataSource 始终承担 provider identity。优先复用 verified `(API_FOOTBALL, externalId)`；只有本地 Fixture 的 Team logo provider ID、canonical Team、HOME/AWAY、唯一候选和唯一约束全部一致时才允许安全创建。

## 6. 缺口分类

实现并输出 OFFICIAL_ALIAS_MISSING、TEAM_DATASOURCE_MISSING、CANONICAL_TEAM_MISSING、MULTIPLE_TIME_CANDIDATES、ROLE_CONFLICT、LEAGUE_CONFLICT、NO_LOCAL_FIXTURE、OTHER；写入前额外检查 ALIAS_CONFLICT/PROVIDER_ID_CONFLICT。当前最终剩余 6 条均为 LEAGUE_CONFLICT。

## 7. SAFE 规则

自动写入必须同时满足：

1. 冻结 ±30 分钟窗口；
2. 唯一严格候选；
3. HOME 只能对应 candidate HOME、AWAY 只能对应 candidate AWAY；
4. canonical Team 唯一；
5. TeamDataSource 已 verified 或满足强证据安全创建；
6. 联赛 identity 一致，或由一侧 verified Alias + 时间 + 角色唯一消歧；
7. 无 Alias/Provider ID 冲突；
8. 同一 official normalized name 不产生多个 canonical 提案。

未使用 Levenshtein、includes、startsWith、拼音、中文相似度或 LLM 猜测作为写入依据。

## 8. Dry Run 结果

第一轮（完全无写入）：30 个唯一球队名，safe Alias 4、safe TeamDataSource 4、人工复核 36 个角色、冲突 0、API 请求 0。第一轮安全结果落库后，verified counterpart 可复用；第二轮 Dry Run：18 条剩余 Entry、26 个唯一球队名、existing verified 角色 12、safe Alias 7、safe TeamDataSource 14、人工复核 12 个角色、冲突 0、API 请求 0。

## 9. 新增 Alias

共创建 11 个 verified Alias，confidence=95，source=`BOOTSTRAP_SAFE_RESOLVER`：赫尔辛堡、韦纳穆、阿瓦伊、巴西雷加塔斯、奥林匹亚科斯、布拉迪斯拉发、费内巴切、里昂、里瓦达维亚独立、雷科莱塔、圣吉尔联合。

## 10. 新增 TeamDataSource

共创建 18 个 verified API_FOOTBALL TeamDataSource。对应 provider IDs：811、2163、145、146、413、553、656、2240、637、611、80、628、124、473、451、10476、327、1393。

## 11. 冲突

Dry Run 与写入前二次唯一约束检查均为 0 冲突；没有覆盖 Alias，没有 HOME/AWAY 反转，没有 provider externalId 抢占。

## 12. Manual Review

最终保留 6 条 Entry、12 个球队角色：周二002、周二004、周二006、北单 0011、0012、0013。每条均有本地时间候选，但缺少足够的 verified identity/联赛消歧证据，因此保持 UNMATCHED。

## 13. Matcher Before

officialEntries 23、matchedEntries 3、unmatchedEntries 20、ambiguousEntries 0、uniqueMatchedMatches 2、matchRate 13.04%。

## 14. Matcher After

冻结 Matcher 2.0 重跑后：officialEntries 23、matchedEntries 17、unmatchedEntries 6、ambiguousEntries 0、uniqueMatchedMatches 10。

## 15. Match Rate

Entry matchRate 从 13.04% 提升到 73.91%，提升 60.87 个百分点。唯一赛事口径为 matched 10 / official union 16，unique coverage 62.50%。没有为达到理想 80% 降低标准。

## 16. 竞彩结果

竞彩 7/10 MATCHED、3 UNMATCHED。已匹配：周二001、003、005、007、008、009、010；待复核：周二002、004、006。所有已匹配记录均保持 HOME→HOME、AWAY→AWAY，confidence 为 90 或 95。

## 17. 北单结果

北单 10/13 MATCHED、3 UNMATCHED。已匹配为 0001 至 0010；待复核为 0011 至 0013。confidence 为 90 或 95。

## 18. 重叠比赛

确认 7 场竞彩/北单重叠赛事绑定到同一 canonical Match：Match 3015、3042、3081、3120、3122、3191、3197。页面并集因此从发现更多 identity 前的 22 个临时分组收口为 16 场真实唯一赛事。

## 19. Integrity

Matcher 后：staleMatchReferences=0、missingDataSources=0、fixtureConflicts=0、validMatchReferences=17，Integrity PASS。

## 20. Ready matchQuality

保留 `BUSINESS_DAY_READY`，新增 `matchCoverage` 与 `matchQuality`。当前为 PARTIAL：officialUniqueMatches 16、matchedUniqueMatches 10、unmatchedEntries 6、entry matchRate 73.91%、unique matchRate 62.50%。

## 21. Today unmatched 语义

Today API 仍返回全部 16 场官方唯一赛事，其中 6 张未匹配卡片继续展示官方中文名、官方编号、时间和竞彩/北单身份，状态保持“数据匹配中”，不会消失或显示伪比分/伪 AI 分数。

## 22. Dashboard 质量状态

Dashboard 在 READY 之外增加轻量“赛事匹配 10 / 16”入口，并显示 6 条官方记录正在匹配；点击进入 Today Matches 查看，不把 PARTIAL 表达成全量关联完成。

## 23. Bootstrap 集成

新业务日顺序已变为：Official Sync → exact-date Fixture Sync → Team Identity Safe Resolver → Frozen Matcher → Integrity → BUSINESS_DAY_READY。Resolver 只读本地 Fixture 池。

## 24. API Request Cost

两轮 Dry Run、两轮 SAFE 应用、Matcher、Integrity、Review API 的 API-Football requests 均为 0。应用前后本进程 `externalApiRequestsSinceStart=0`。

## 25. Idempotency

第三次执行：aliasesCreated=0、providerMappingsCreated=0、conflicts=0；Matcher 仍为 17/23，Integrity 仍为 0/0/0。

## 26. Identity Growth Guard

阈值按当前未匹配唯一球队数动态计算：Alias 与 TeamDataSource 提案均不得超过 unique official teams 的 80%，且每个 official normalized name 最多一个 Alias、每个 canonical Team/provider 最多一个映射。第二轮阈值 21，提案为 7/14，PASS；异常时返回 `IDENTITY_GROWTH_ANOMALY` 并零写入。

## 27. PREMATCH 保护

没有修改、暂停或重置 PREMATCH Planner、Worker、Cron 或 Cursor。PARTIAL Ready 下，PREMATCH 仍只会处理已有 matchId 的官方赛事。

## 28. 2026-08-12 观察状态

`DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true` 保持不变；没有清理 Cursor、没有改 10:15 slot。下一真实业务日必须自动记录 aliasesCreated、providerMappingsCreated、manualReview、matchRate，并完成完整链路后才能决定 Phase 6 总体 PASS。

## 29. Build

- NestJS build：PASS
- Next.js build：PASS（27/27 页面）
- backend TypeScript：PASS
- frontend TypeScript：PASS
- Prisma validate：PASS；本阶段未修改 Prisma schema

## 30. 最终结论

Resolver 安全完成、Matcher 覆盖显著提升、无错误绑定证据、Integrity PASS、API requests=0、重复执行幂等。因此本阶段状态为：

`BOOTSTRAP_TEAM_IDENTITY_RESOLVER_PASS`

但 Phase 6 总体继续保持：

`DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`

## 修改文件

- `backend/src/modules/daily-bootstrap/bootstrap-team-identity-resolver.service.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.module.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.controller.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.service.ts`
- `backend/src/modules/team-identity/team-identity.service.ts`（仅增加 Alias cache 清理）
- `backend/src/modules/match/official-match-list.service.ts`
- `frontend/src/services/official-matches.ts`
- `frontend/src/services/matches.ts`
- `frontend/src/components/match/TodayMatches.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `docs/phase6-1-bootstrap-team-identity-resolver.md`

未修改 Matcher 2.0、±30 分钟、Team/League Translation、Prisma、Odds V2、PREMATCH Planner/Worker、Standings/Availability Contract、赔率 UI。
