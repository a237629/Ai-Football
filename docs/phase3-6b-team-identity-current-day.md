# Phase 3.6B 当前业务日 Team Identity 补全报告

业务日：`2026-08-10`  
执行范围：本地 Team Identity 补全、冻结 Matcher 重跑、Integrity、Planner 与构建验证  
结论：`BUDGET_GUARD`，当前不是 `CANARY_READY`

## 1. 21 场官方赛事

补全前 21 条 Entry 均为 `UNMATCHED`，原因均为 `TEAM_IDENTITY_MISSING: 时间候选存在，但主客队identity未同时确认`。

| Entry ID | 市场 | 官方编号 | 联赛 | 官方主队 | 官方客队 | 官方开赛 UTC |
| ---: | --- | --- | --- | --- | --- | --- |
| 1063 | JINGCAI | 周一001 | 瑞典超级联赛 | 天狼星 | 布鲁马波卡纳 | 2026-08-10T17:00:00Z |
| 1064 | JINGCAI | 周一002 | 瑞典超级联赛 | 韦斯特罗斯 | 佐加顿斯 | 2026-08-10T17:00:00Z |
| 1065 | JINGCAI | 周一003 | 葡萄牙超级联赛 | 圣克拉拉 | 葡萄牙国民 | 2026-08-10T19:15:00Z |
| 1066 | BEIDAN | 26083-0273-B105148 | 罗甲 | 博托沙尼 | 胡内多阿拉乌鸦 | 2026-08-10T15:25:00Z |
| 1067 | BEIDAN | 26083-0274-B97646 | 丹超 | 锡尔克堡 | 欧登塞 | 2026-08-10T16:55:00Z |
| 1068 | BEIDAN | 26083-0275-B52711 | 瑞典超 | 天狼星 | 布鲁马波卡纳 | 2026-08-10T16:55:00Z |
| 1069 | BEIDAN | 26083-0276-B52712 | 瑞典超 | 韦斯特罗斯 | 佐加顿斯 | 2026-08-10T16:55:00Z |
| 1070 | BEIDAN | 26083-0277-B108038 | 葡甲 | 本菲卡B队 | 雷克索斯 | 2026-08-10T16:55:00Z |
| 1071 | BEIDAN | 26083-0278-B108042 | 葡甲 | 洛罗萨卢西塔尼亚 | 波尔图B队 | 2026-08-10T16:55:00Z |
| 1072 | BEIDAN | 26083-0279-B51801 | 挪甲 | 莫斯 | 奥德 | 2026-08-10T16:55:00Z |
| 1073 | BEIDAN | 26083-0280-B52503 | 瑞典甲 | 诺尔比 | 厄勒布鲁 | 2026-08-10T16:55:00Z |
| 1074 | BEIDAN | 26083-0281-B99148 | 荷乙 | PSV埃因霍温青年队 | 福伦丹 | 2026-08-10T17:55:00Z |
| 1075 | BEIDAN | 26083-0282-B99147 | 荷乙 | 阿尔克马尔青年队 | FC埃因霍温 | 2026-08-10T17:55:00Z |
| 1076 | BEIDAN | 26083-0283-B105147 | 罗甲 | 塞普西 | 布加勒斯特星 | 2026-08-10T18:25:00Z |
| 1077 | BEIDAN | 26083-0284-B102759 | 英联杯 | 普利茅斯 | 埃克塞特城 | 2026-08-10T18:55:00Z |
| 1078 | BEIDAN | 26083-0285-B107412 | 葡超 | 圣塔克拉拉 | 葡萄牙国民 | 2026-08-10T19:10:00Z |
| 1079 | BEIDAN | 26083-0286-B54623 | 冰岛超 | 弗拉姆 | KR雷克雅未克 | 2026-08-10T19:10:00Z |
| 1080 | BEIDAN | 26083-0287-B110541 | 阿职联 | 班菲尔德 | 贝尔格拉诺 | 2026-08-10T21:55:00Z |
| 1081 | BEIDAN | 26083-0288-B55047 | 巴西乙 | 戈亚斯 | 隆德里纳 | 2026-08-10T22:00:00Z |
| 1082 | BEIDAN | 26083-0289-B53714 | 智利甲 | 奥达克斯意大利人 | 纽布莱恩斯 | 2026-08-10T22:00:00Z |
| 1083 | BEIDAN | 26083-0290-B110532 | 阿职联 | 圣菲联合 | 科尔多瓦中央 | 2026-08-10T22:00:00Z |

## 2. 官方球队唯一数量

官方唯一球队名称共 37 个。`圣克拉拉` 与 `圣塔克拉拉` 是两个官方字符串，但安全归一到同一 canonical Team；因此 19 条已匹配 Entry 对应 33 个已确认官方 Alias。剩余 4 个名称来自两场人工复核比赛。

## 3-6. 每场时间候选、Candidate Match、API Team 与联赛证据

冻结 Matcher 的时间范围为 ±30 分钟。下表只标记经全量时间候选审计后可确认的目标；完整全量候选可由 `backend/scripts/phase3-6b-audit-team-identity.ts --summary` 重现。

| 官方编号 | Candidate Match | fixtureId | Candidate UTC | 差值 | API HOME（Team ID） | API AWAY（Team ID） | API 联赛（ID） | 决策 |
| --- | ---: | --- | --- | ---: | --- | --- | --- | --- |
| 周一001 | 2932 | 1494239 | 17:00 | 0m | Sirius (370) | IF Brommapojkarna (371) | Allsvenskan (113) | SAFE_ALIAS_CREATE |
| 周一002 | 2933 | 1494240 | 17:00 | 0m | Vasteras SK FK (2241) | Djurgardens IF (364) | Allsvenskan (113) | SAFE_ALIAS_CREATE |
| 周一003 | 2974 | 1575453 | 19:15 | 0m | Santa Clara (227) | Nacional (225) | Primeira Liga (94) | SAFE_ALIAS_CREATE |
| 26083-0273-B105148 | 2914 | 1565210 | 15:30 | 5m | FC Botosani (2581) | Corvinul Hunedoara (20034) | Liga I (283) | SAFE_ALIAS_CREATE |
| 26083-0274-B97646 | 2940 | 1548989 | 17:00 | 5m | Silkeborg (2073) | Odense (405) | Superliga (119) | SAFE_ALIAS_CREATE |
| 26083-0275-B52711 | 2932 | 1494239 | 17:00 | 5m | Sirius (370) | IF Brommapojkarna (371) | Allsvenskan (113) | SAFE_ALIAS_CREATE |
| 26083-0276-B52712 | 2933 | 1494240 | 17:00 | 5m | Vasteras SK FK (2241) | Djurgardens IF (364) | Allsvenskan (113) | SAFE_ALIAS_CREATE |
| 26083-0277-B108038 | 2943 | 1576441 | 17:00 | 5m | Benfica B (229) | Leixoes (244) | Segunda Liga (95) | SAFE_ALIAS_CREATE |
| 26083-0278-B108042 | 2944 | 1576444 | 17:00 | 5m | Lusitânia Lourosa (6358) | FC Porto B (243) | Segunda Liga (95) | SAFE_ALIAS_CREATE |
| 26083-0279-B51801 | 2934 | 1495905 | 17:00 | 5m | Moss (7012) | ODD Ballklubb (330) | 1. Division (104) | SAFE_ALIAS_CREATE |
| 26083-0280-B52503 | 2939 | 1497652 | 17:00 | 5m | Norrby IF (2173) | Orebro SK (365) | Superettan (114) | SAFE_ALIAS_CREATE |
| 26083-0281-B99148 | 2957 | 1551746 | 18:00 | 5m | Jong PSV U21 (411) | FC Volendam (416) | Eerste Divisie (89) | SAFE_ALIAS_CREATE |
| 26083-0282-B99147 | 2956 | 1551745 | 18:00 | 5m | Jong AZ (418) | FC Eindhoven (422) | Eerste Divisie (89) | SAFE_ALIAS_CREATE |
| 26083-0283-B105147 | 2962 | 1565212 | 18:30 | 5m | Sepsi OSK Sfantu Gheorghe (2585) | FCSB (559) | Liga I (283) | SAFE_ALIAS_CREATE |
| 26083-0284-B102759 | 2969 | 1567409 | 19:00 | 5m | Plymouth (1357) | Exeter City (1364) | League Cup (48) | SAFE_ALIAS_CREATE |
| 26083-0285-B107412 | 2974 | 1575453 | 19:15 | 5m | Santa Clara (227) | Nacional (225) | Primeira Liga (94) | SAFE_ALIAS_CREATE |
| 26083-0286-B54623 | 2972 | 1508831 | 19:15 | 5m | Fram Reykjavik (2117) | KR Reykjavik (271) | Úrvalsdeild (164) | SAFE_ALIAS_CREATE |
| 26083-0287-B110541 | 2982 | 1493049 | 22:00 | 5m | Banfield (449) | Belgrano Cordoba (440) | Liga Profesional Argentina (128) | SAFE_ALIAS_CREATE |
| 26083-0288-B55047 | 2986 | 1520805 | 22:30 | 30m | Goias (151) | Londrina (148) | Serie B (72) | SAFE_ALIAS_CREATE |
| 26083-0289-B53714 | — | — | — | — | 本地无 Audax Italiano | 本地无 Ñublense | 时间候选中无智利甲目标 | MANUAL_REVIEW_REQUIRED |
| 26083-0290-B110532 | — | — | — | — | 本地无 Union Santa Fe | 本地无 Central Cordoba | 唯一阿职联时间候选为 Banfield vs Belgrano，队伍不符 | MANUAL_REVIEW_REQUIRED |

全量候选数按 Entry 为 6 至 20 个不等；候选选择不是简单取“时间最近”。同一联赛同时开赛的瑞典超、葡甲、荷乙场次均通过主客语义与位置逐场分离。两场本地缺失比赛没有被绑定到错误的同联赛候选。

## 7-9. 原有、缺失与冲突 TeamAlias

补全前：

- 37 个官方名称的 verified TeamAlias：0；
- ALIAS_MISSING：37；
- ALIAS_CONFLICT：0。

写入前逐个 normalizedAlias 检查所有 verified identity；没有发现同名绑定到其他 canonical Team 的旧 Alias，因此没有覆盖任何旧映射。

## 10. 新增 Alias

新增 33 条，`source=OFFICIAL_TIME_ROLE_LEAGUE_REVIEW`、`verified=true`、`confidence=95`：

| 官方名称 | canonicalTeamId | API Team ID | canonical name |
| --- | ---: | --- | --- |
| 博托沙尼 | 20737 | 2581 | FC Botosani |
| 胡内多阿拉乌鸦 | 20738 | 20034 | Corvinul Hunedoara |
| 锡尔克堡 | 20789 | 2073 | Silkeborg |
| 欧登塞 | 20790 | 405 | Odense |
| 天狼星 | 20773 | 370 | Sirius |
| 布鲁马波卡纳 | 20774 | 371 | IF Brommapojkarna |
| 韦斯特罗斯 | 20775 | 2241 | Vasteras SK FK |
| 佐加顿斯 | 20776 | 364 | Djurgardens IF |
| 本菲卡B队 | 20795 | 229 | Benfica B |
| 雷克索斯 | 20796 | 244 | Leixoes |
| 洛罗萨卢西塔尼亚 | 20797 | 6358 | Lusitânia Lourosa |
| 波尔图B队 | 20798 | 243 | FC Porto B |
| 莫斯 | 20777 | 7012 | Moss |
| 奥德 | 20778 | 330 | ODD Ballklubb |
| 诺尔比 | 20787 | 2173 | Norrby IF |
| 厄勒布鲁 | 20788 | 365 | Orebro SK |
| PSV埃因霍温青年队 | 20825 | 411 | Jong PSV U21 |
| 福伦丹 | 20826 | 416 | FC Volendam |
| 阿尔克马尔青年队 | 20823 | 418 | Jong AZ |
| FC埃因霍温 | 20824 | 422 | FC Eindhoven |
| 塞普西 | 20835 | 2585 | Sepsi OSK Sfantu Gheorghe |
| 布加勒斯特星 | 20836 | 559 | FCSB |
| 普利茅斯 | 20849 | 1357 | Plymouth |
| 埃克塞特城 | 20850 | 1364 | Exeter City |
| 圣塔克拉拉 | 20859 | 227 | Santa Clara |
| 圣克拉拉 | 20859 | 227 | Santa Clara |
| 葡萄牙国民 | 20860 | 225 | Nacional |
| 弗拉姆 | 20855 | 2117 | Fram Reykjavik |
| KR雷克雅未克 | 20856 | 271 | KR Reykjavik |
| 班菲尔德 | 20875 | 449 | Banfield |
| 贝尔格拉诺 | 20876 | 440 | Belgrano Cordoba |
| 戈亚斯 | 20883 | 151 | Goias |
| 隆德里纳 | 20884 | 148 | Londrina |

existingAliases=0，createdAliases=33，conflicts=0，manualReview Entries=2（4 个球队名称）。

## 11-13. Alias 证据、主客方向与联赛辅助

每个自动写入项都通过以下验证：

- `UNIQUE_REVIEWED_MATCHUP`：从全量 ±30 分钟本地候选中逐场确认；
- `ROLE_CONSISTENT`：官方 HOME 只写 candidate HOME，官方 AWAY 只写 candidate AWAY；
- `HOME_TO_HOME` / `AWAY_TO_AWAY`：脚本按位置构造映射，不包含反转分支；
- `LEAGUE_CONSISTENT`：candidate leagueId 与逐场审计值一致；
- DataSource 必须为当前 API-Football provider，API Team ID 必须能由本地 Team logo 解析；
- 时间差必须小于或等于冻结的 30 分钟。

字符串只用于人工辅助确认对阵语义，没有通过 Levenshtein、includes、startsWith、拼音或字符相似度自动绑定。

## 14-15. Matcher 重跑与 Match Rate

冻结 Matcher 2.0 重跑结果：

| 指标 | 值 |
| --- | ---: |
| officialEntries | 21 |
| matchedEntries | 19 |
| unmatchedEntries | 2 |
| ambiguousEntries | 0 |
| matchRate | 90.48% |
| unique official matches | 18 |
| unique matched Matches | 16 |

18 个 unique official matches 的差异来自 3 场竞彩/北单重叠。匹配置信度：18 条为 95，巴西乙 30 分钟边界样本为 90。

## 16. 3 场竞彩结果

| 编号 | 主队 | 客队 | fixture | matchId | confidence |
| --- | --- | --- | --- | ---: | ---: |
| 周一001 | 天狼星 | 布鲁马波卡纳 | 1494239 | 2932 | 95 |
| 周一002 | 韦斯特罗斯 | 佐加顿斯 | 1494240 | 2933 | 95 |
| 周一003 | 圣克拉拉 | 葡萄牙国民 | 1575453 | 2974 | 95 |

竞彩 3/3，主客方向全部一致。

## 17. 18 场北单结果

| 官方编号 | fixture | matchId | confidence | 结果 |
| --- | --- | ---: | ---: | --- |
| 26083-0273-B105148 | 1565210 | 2914 | 95 | MATCHED |
| 26083-0274-B97646 | 1548989 | 2940 | 95 | MATCHED |
| 26083-0275-B52711 | 1494239 | 2932 | 95 | MATCHED |
| 26083-0276-B52712 | 1494240 | 2933 | 95 | MATCHED |
| 26083-0277-B108038 | 1576441 | 2943 | 95 | MATCHED |
| 26083-0278-B108042 | 1576444 | 2944 | 95 | MATCHED |
| 26083-0279-B51801 | 1495905 | 2934 | 95 | MATCHED |
| 26083-0280-B52503 | 1497652 | 2939 | 95 | MATCHED |
| 26083-0281-B99148 | 1551746 | 2957 | 95 | MATCHED |
| 26083-0282-B99147 | 1551745 | 2956 | 95 | MATCHED |
| 26083-0283-B105147 | 1565212 | 2962 | 95 | MATCHED |
| 26083-0284-B102759 | 1567409 | 2969 | 95 | MATCHED |
| 26083-0285-B107412 | 1575453 | 2974 | 95 | MATCHED |
| 26083-0286-B54623 | 1508831 | 2972 | 95 | MATCHED |
| 26083-0287-B110541 | 1493049 | 2982 | 95 | MATCHED |
| 26083-0288-B55047 | 1520805 | 2986 | 90 | MATCHED |
| 26083-0289-B53714 | — | — | — | UNMATCHED |
| 26083-0290-B110532 | — | — | — | UNMATCHED |

北单 16/18。所有已匹配项均为 HOME→HOME、AWAY→AWAY。

## 18. Unmatched 原因

- `26083-0289-B53714`：本地 ±30 分钟候选中没有奥达克斯意大利人 vs 纽布莱恩斯对应 canonical Match；保留 `TEAM_IDENTITY_MISSING`。
- `26083-0290-B110532`：本地唯一联赛匹配候选是 Banfield vs Belgrano，与官方圣菲联合 vs 科尔多瓦中央不符；保留 `TEAM_IDENTITY_MISSING`。

两场均为 `MANUAL_REVIEW_REQUIRED`，未发起外部 Team/fixture 请求，未强绑。

## 19. Integrity

调用 `GET /data-center/official-match-integrity?date=2026-08-10`：

- matchedEntries=19
- validMatchReferences=19
- staleMatchReferences=0
- missingDataSources=0
- fixtureConflicts=0
- problems=0

结果：PASS。

## 20-21. 状态分布与 SCHEDULED

16 个 unique matched fixture：

- SCHEDULED=16
- LIVE=0
- FINISHED=0
- POSTPONED=0
- CANCELLED=0

未来仍未开赛的 matched SCHEDULED fixture：16。

## 22-23. Planner 与 plannedRequests

使用真实时间 `2026-08-10T12:43:36.370Z` 调用 `POST /admin/odds-v2/prematch/plan`：

| 指标 | 值 |
| --- | ---: |
| officialUniqueMatches | 18 |
| matchedMatches | 16 |
| scheduledCandidates | 16 |
| plannedRequests | 0 |
| expectedRequestCost | 0 |

skipped 分类：`unmatched=2`、`budgetGuard=16`，其他分类均为 0。前 10 个 Plan Item 为空。

真实原因：Planner 的 `OddsBudgetGuard.current()` 读取最新持久化 `SYNC_LOG`，得到 `dailyRemaining=94 / dailyLimit=7500`（1.25%），因此 16 个候选全部被 `BUDGET_GUARD` 拦截。上一阶段独立 `/status` 曾确认真实额度充足，但本轮禁止外部 API 请求；没有为得到 `CANARY_READY` 再调用 `/status`，也没有伪造或手工更新 quota 日志。

## 24. externalApiRequests

API-Football externalRequests=0：未调用 `/fixtures`、`/teams`、`/search`、`/odds` 或 `/status`。没有启动 PREMATCH Worker。

## 25. Scheduler 状态

根接口实测：

```json
{
  "externalSchedulersDisabled": true,
  "sportterySchedulerDisabled": true
}
```

Match、LIVE_STATUS、Legacy Odds、PREMATCH、LIVE Odds Scheduler 均保持关闭。

## 26. Build

| 验证 | 结果 |
| --- | --- |
| backend `npm run build` | PASS |
| frontend `npm run build` | PASS（27 routes） |
| backend `npx tsc --noEmit` | PASS |
| frontend `npx tsc --noEmit` | PASS |
| backend `npx prisma validate` | PASS |

## 27. 是否 CANARY_READY

**否。** Team Identity 与 Matcher 前置已从 0/21 改善到 19/21，Integrity PASS，16 个唯一 fixture 均为 SCHEDULED；但正式 Planner 因本地 quota 状态命中 `BUDGET_GUARD`，`plannedRequests=0`。

本轮停止于此：未运行 PREMATCH Canary、未调用 `/odds`、未开启 Cron、未修改 Matcher/Match/kickoff/市场身份/Prisma/赔率 UI。

## 本轮新增工具文件

- `backend/scripts/phase3-6b-audit-team-identity.ts`
- `backend/scripts/phase3-6b-apply-safe-team-aliases.ts`
- `backend/scripts/phase3-6b-final-summary.ts`
- `docs/phase3-6b-team-identity-current-day.md`
