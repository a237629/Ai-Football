# 赔率数据源与现有赔率架构审计

审计日期：2026-08-08（Asia/Shanghai）  
审计范围：只读代码、数据库、当前 API-Football 账户真实响应、中国体育彩票官方竞彩足球快照。  
审计约束：本轮未修改赔率业务代码、Prisma、前端、Match、Matcher 或实时状态同步；未生成模拟或随机赔率。

## 结论摘要

1. **API-Football 可以继续承担赛事基础数据源，但当前条件下不适合作为本产品唯一、主要的赔率数据源。** 原始 API 确实提供丰富的赛前赔率和独立的滚球赔率接口；问题在于当前 Free 套餐日限额 100，而仅完整读取本业务窗口两个自然日的赛前赔率第一页至末页就需要 113 次请求。
2. **当前产品对活跃官方赛事的真实赔率覆盖为 0。** 覆盖率快照时，matched active 为 98 场，`OddsHistory`、旧 `Odds` 和 `Handicap` 对这些比赛均无记录；1X2、亚洲让球、大小球及三项齐全覆盖率全部为 0%。
3. **现有赔率同步链路不能正确形成可用赔率历史。** 它只请求自然日 `/odds`、不翻页、同日结果永久缓存；适配器又把大量不同 bet 压成 `RESULT`，同步去重键不包含 bet/盘口线，导致历史库中已有的 34,791 行几乎全部集中到一场旧比赛，不能视为有效覆盖或可靠变盘曲线。
4. **赛前与滚球赔率必须拆开建模。** `/odds` 返回具名 bookmaker；`/odds/live` 的真实响应没有 bookmaker 维度，只有市场、选项、`main`、`suspended` 等字段。不能把两类数据混成同一博彩公司时间线，也不能声称滚球数据来自 Bet365 等具名公司。
5. **中国体育彩票官方快照包含官方赔率能力。** 当前快照的 `oddsList` 中，`HAD`（胜平负）和 `HHAD`（让球胜平负）有实际数值；`CRS`、`TTG`、`HAFU` 也有玩法条目，但当前抽查条目的赔率值为空。它必须以 `SPORTTERY` 独立来源保存，不能与海外 `BOOKMAKER` 混合。
6. 下一阶段最小方案应先确定第二赔率源/套餐与数据契约，再开发同步 V2；不应先开发赔率页面。

## 1. 当前 Odds 完整架构

### 1.1 真实代码链路

```text
API-Football /odds
  -> ApiFootballProvider.getOdds()
  -> ApiFootballAdapter.normalizeOdds()
  -> SyncOddsService
  -> OddsHistory
  -> GET /matches/:id/odds-history
  -> frontend matches service
  -> LiveMarketCenter / OddsTrendChart
```

主要文件：

- `backend/src/modules/data-provider/providers/api-football.provider.ts`
- `backend/src/modules/data-provider/adapters/api-football.adapter.ts`
- `backend/src/modules/data-provider/services/sync-odds.service.ts`
- `backend/src/modules/odds/odds.service.ts`
- `backend/src/modules/match/match.controller.ts`
- `frontend/src/services/matches.ts`
- `frontend/src/components/matches/OddsTrendChart.tsx`
- `frontend/src/components/matches/LiveMarketCenter.tsx`

另有一条旧链路：`Odds`、`Handicap` -> `MatchService` / `OfficialMatchListService` -> 比赛列表或详情。当前数据库中这两个旧表均为 0 行，且它们没有被当前赔率同步写入，因此不能提供真实赔率。

### 1.2 当前链路的关键缺陷

- Provider 调用 `/odds?date=<服务器当日>&timezone=Asia/Shanghai`，没有按中国彩票业务窗口请求两个自然日，也没有限定 OfficialMarketEntry 对应比赛。
- API 响应分页每页 10 个 fixture；Provider 没有传递/遍历 `page`，实际只拿第一页。
- `oddsCache` 只有 `date`，没有 TTL。同一进程同一天第一次拉取后，后续每分钟任务都复用旧响应，无法捕获真实变盘。
- Adapter 只明确识别 `Match Winner`、`Asian Handicap`、`Goals Over/Under`；其余大量市场全部折叠为 `RESULT`。
- Adapter 丢弃 `bookmakerId`、`betId`、bet 名称、selection 语义、`main`、`suspended` 和源端 `update` 时间。
- `SyncOddsService` 的“最新记录”比较键仅为 `matchId + marketType + company`，不含 bet、盘口线或 selection。不同盘口会互相覆盖比较并制造伪变化。
- 同步任务虽每分钟触发，但上述同日缓存意味着它并不等于每分钟获取新赔率。
- 同步仍保留 Mock provider 回退路径。未来真实赔率链路必须明确禁止用 Mock 填充产品数据。

### 1.3 Mock/静态残留和未形成真实闭环的 UI

- `frontend/src/components/matches/MatchDetail.tsx` 是旧静态详情组件，球队、比分、赔率、趋势和 AI 数据均硬编码；旧路由 `/matches/[id]` 使用它。
- `frontend/src/components/dashboard/OddsTrendAnalysis.tsx` 使用固定时间轴和固定赔率数组，并标记“实时绘制”，实际不是接口数据。
- `frontend/src/components/dashboard/MarketOverview.tsx` 的赛事数、实时比赛数、赔率变化数和更新时间为固定 ticker 数据。
- `/odds/european`、`/odds/asian`、`/odds/totals` 当前仍是 Coming Soon。
- `OddsCharts.tsx` 读取旧 `Odds` / `Handicap`，并有用于绘图的占位回退；当前旧表无数据，不能证明真实赔率支持。
- `OddsTrendChart.tsx` 和 `LiveMarketCenter.tsx` 确实接入 `OddsHistory`，但当前 active 官方赛事没有记录；所谓“初盘”只是本地第一条采集，“当前”只是本地最后一条采集，源端并未标记 opening/current。

## 2. 当前 Prisma 结构

### 2.1 实际模型

`OddsHistory`：

| 字段 | 能力 |
|---|---|
| `matchId` | 关联 Match |
| `marketType` | `EUROPEAN_ODDS` / `ASIAN_HANDICAP` / `OVER_UNDER` / `RESULT` |
| `company` | 博彩公司名称字符串 |
| `homeOdds`, `drawOdds`, `awayOdds` | 三个通用赔率槽位 |
| `line` | 可选盘口线 |
| `createdAt` | 本地入库时间 |

旧 `Odds` 保存 `type/company/home/draw/away/createdAt`，没有盘口线；旧 `Handicap` 保存 `market/line/homeOdds/awayOdds/changeType/createdAt`，没有 bookmaker/source。

当前没有独立的 `Bookmaker`、`OddsMarket`、`OddsSnapshot`、selection 或 source 模型。

### 2.2 表达能力判断

- 可以物理保存同一比赛的多个时间点，因为 `OddsHistory` 没有唯一约束覆盖时间轴。
- 但不能可靠表达“同一 bookmaker + 同一 bet + 同一盘口线 + 同一 selection + 同一采样批次”。
- 不能区分 `SPORTTERY` 与 `BOOKMAKER`，也不能区分 `PRE_MATCH` 与 `LIVE`。
- `home/draw/away` 无法通用表达 Over/Under、Both Teams To Score、Correct Score 等 selection。
- 只有本地 `createdAt`，没有 provider/bookmaker 的原始更新时间；无法证明赔率的源端新鲜度。

因此，当前模型不是“只能保存最新值”，但也不能忠实、安全地保存未来所需的真实多市场变盘历史。

## 3. API-Football 真实赔率能力

本次使用当前项目配置的真实账户直接请求，未使用文档猜测或 mock。

### 3.1 赛前接口实测

| 请求 | HTTP | results | 总页数 |
|---|---:|---:|---:|
| `/odds?date=2026-08-08&timezone=Asia/Shanghai&page=1` | 200 | 10 | 66 |
| `/odds?date=2026-08-09&timezone=Asia/Shanghai&page=1` | 200 | 10 | 47 |

真实返回中确认存在的核心 bet 名称：

- `Match Winner`
- `Asian Handicap`
- `Goals Over/Under`
- `Both Teams Score`
- `Double Chance`
- `Exact Score`
- `Correct Score First Half`
- `Correct Score Second Half`
- `First Half Winner`
- `Second Half Winner`
- `Goals Over/Under First Half`
- `Goals Over/Under Second Half`
- `Handicap Result`
- `Half Time/Full Time`
- 以及角球、牌、球队进球、球员相关等其他市场。

结论：API 原始赛前能力覆盖 1X2、亚洲让球、大小球、双方进球、双重机会、正确比分以及更多市场。这里描述的是**原始 API 能力**，不是当前产品覆盖。

## 4. PRE_MATCH 与 LIVE 能力

| 能力 | 原始 API | 当前 Provider/产品 |
|---|---|---|
| PRE_MATCH | AVAILABLE，`/odds` | PARTIAL：只取第一页、同日永久缓存、当前 active 覆盖 0 |
| LIVE | AVAILABLE，`/odds/live` | UNAVAILABLE：现有 Provider 没有调用或入库该接口 |
| 具名 bookmaker 的 LIVE | UNAVAILABLE（实测响应无 bookmaker 字段） | UNAVAILABLE |

`/odds/live` 实测 HTTP 200，单页返回 92 场。每条赔率市场包含 `id`、`name`、`values`；selection 包含 `value`、`odd`、`handicap`、`main`、`suspended`。确认存在 `Asian Handicap`、`Over/Under Line`、`Fulltime Result`、`Both Teams to Score`、`Double Chance`、`Final Score` 等。

LIVE 响应没有 bookmaker id/name，因此它只能作为独立的聚合滚球源，不能并入 Bet365、Pinnacle 等赛前公司的变盘曲线。

## 5. Bookmaker 覆盖

两个赛前日期第一页合并后实际出现 14 家：

| bookmakerId | bookmakerName |
|---:|---|
| 1 | 10Bet |
| 7 | William Hill |
| 8 | Bet365 |
| 2 | Marathonbet |
| 16 | Unibet |
| 3 | Betfair |
| 36 | BetVictor |
| 4 | Pinnacle |
| 5 | SBO |
| 11 | 1xBet |
| 32 | Betano |
| 34 | Superbet |
| 21 | 888Sport |
| 9 | Dafabet |

常见主流公司 Bet365、William Hill、Pinnacle、Betfair、SBO、Unibet 均在样本中出现。该数字是两个第一页的并集，不代表每场都有 14 家。

## 6. 20 场 matched active 官方赛事抽查

抽样于审计期间按开赛时间形成确定性样本，覆盖 5 场竞彩+北单重叠、1 场仅竞彩、14 场仅北单。抽样时 matched active 唯一 Match 已随实时状态从 98 变为 97；这是比赛转为 FINISHED 后离开 active 集合造成的正常动态变化。

`1X2/AH/OU` 中 `N` 表示数据库无对应真实记录。

|#|市场/官方编号|matchId|fixtureId|联赛|比赛（北京时间）|1X2|AH|OU|公司数|最新赔率时间|结果|
|---:|---|---:|---:|---|---|:---:|:---:|:---:|---:|---|---|
|1|北单 26083-0081-B51567 / 竞彩 周六006|746|1494730|挪威超|Valerenga vs Bodo/Glimt（08-08 20:00）|N|N|N|0|--|NO_ODDS|
|2|北单 26083-0084-B102754 / 竞彩 周六007|877|1567411|英联杯|女王公园巡游者 vs 米尔沃尔（08-08 21:00）|N|N|N|0|--|NO_ODDS|
|3|北单 26083-0085-B52708 / 竞彩 周六008|848|1494238|瑞典超|Orgryte IS vs AIK Stockholm（08-08 21:00）|N|N|N|0|--|NO_ODDS|
|4|北单 26083-0109-B102767 / 竞彩 周六010|1030|1567417|英联杯|斯旺西 vs Birmingham（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|5|北单 26083-0111-B102768 / 竞彩 周六009|1031|1567418|英联杯|西汉姆联 vs Portsmouth（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|6|竞彩 周六025|1684|1492321|巴西甲|博塔弗戈 vs 弗鲁米嫩塞（08-09 08:00）|N|N|N|0|--|NO_ODDS|
|7|北单 26083-0080-B102761|780|1567395|英联杯|Cambridge United vs Barnet（08-08 20:00）|N|N|N|0|--|NO_ODDS|
|8|北单 26083-0083-B99556|846|1553124|爱超|Radomiak Radom vs Gornik Zabrze（08-08 20:45）|N|N|N|0|--|NO_ODDS|
|9|北单 26083-0086-B108043|886|1576445|Segunda Liga|Penafiel vs Portimonense（08-08 21:00）|N|N|N|0|--|NO_ODDS|
|10|北单 26083-0087-B52500|862|1497654|瑞典甲|Osters IF vs Landskrona BoIS（08-08 21:00）|N|N|N|0|--|NO_ODDS|
|11|北单 26083-0088-B105380|913|1567873|2. Liga|Rapid Wien II vs Voitsberg（08-08 21:30）|N|N|N|0|--|NO_ODDS|
|12|北单 26083-0089-B102769|1010|1567388|英联杯|AFC Wimbledon vs Newport County（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|13|北单 26083-0090-B102740|1011|1567389|英联杯|Barnsley vs Wigan（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|14|北单 26083-0091-B110801|1155|1610582|英联杯|Bradford vs Rochdale（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|15|北单 26083-0092-B102760|1012|1567391|英联杯|Bristol Rovers vs Peterborough（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|16|北单 26083-0093-B102766|1013|1567392|英联杯|Bromley vs Reading（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|17|北单 26083-0094-B102748|1014|1567393|英联杯|伯恩利 vs Notts County（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|18|北单 26083-0095-B102750|1015|1567394|英联杯|Burton Albion vs 布莱克本（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|19|北单 26083-0096-B102757|1016|1567396|英联杯|Cardiff vs Swindon Town（08-08 22:00）|N|N|N|0|--|NO_ODDS|
|20|北单 26083-0097-B102745|1017|1567399|英联杯|Crewe vs Accrington ST（08-08 22:00）|N|N|N|0|--|NO_ODDS|

抽样按市场分层后取固定顺序，目的是可复核；不是用于推断 API 原始覆盖的随机统计。部分球队仍显示英文是当前 Match/Identity 展示字段现状，本轮没有修改球队映射。

## 7. 当前 matched active 覆盖率

数据库覆盖快照时 matched active 为 98 场：

|指标|比赛数|覆盖率|
|---|---:|---:|
|总比赛|98|100%|
|有任意真实赔率|0|0%|
|有 1X2|0|0%|
|有亚洲让球|0|0%|
|有大小球|0|0%|
|三个核心市场全部存在|0|0%|

同时核验：这些 active 比赛在旧 `Odds` 表为 0，在 `Handicap` 表也为 0。因此不能用旧表补足上述覆盖。

## 8. 赔率时间戳可靠性

原始赛前 API 在 fixture/bookmaker odds 响应中提供 `update`，实测可见带时区时间；原始 LIVE 响应也提供 UTC `update`。但当前 Adapter 丢弃这些时间，数据库只保存 `OddsHistory.createdAt`，其含义是“本地何时写入”，不是“bookmaker 何时更新”。

结论：**当前产品不能可靠回答一条赔率的源端时间，也不能保证页面所谓即时赔率不是旧缓存。** 进一步问题包括：

- Provider 同日缓存无 TTL，可整日复用首次响应。
- 数据库无 snapshot/source update 字段。
- 官方竞彩 `oddsList.updateDate/updateTime` 在当前抽查数据中为空，只能知道快照 `fetchedAt`，不能知道官方赔率自身更新时间。

在补齐源端时间、采集时间和新鲜度判定前，禁止把历史或缓存值标为“即时赔率”。

## 9. 历史变盘能力

API-Football 本次 `/odds` 实际响应是当前赔率快照，没有返回同一 bookmaker 的历史时间序列。因此历史曲线必须通过定时采集并自行保存快照形成。

当前 `OddsHistory` 全库共有 34,791 行，但全部集中在一场旧的、非当前官方 active 比赛（Match 108，fixture 1493031，Union Santa Fe vs Lanus）。采集跨度约 60 个不同分钟，14 家公司；其中 `RESULT` 达 28,730 行。该异常与市场折叠和不含 bet/line 的比较键一致，不能当作合格的历史赔率资产。

未来有效历史至少需要稳定身份：

```text
sourceType + phase + matchId/fixtureId + bookmakerId
+ betId/marketKey + line + selectionKey + snapshotAt + sourceUpdatedAt
```

只有相同身份的连续快照才能计算开盘、即时盘、变化幅度和曲线。不得把本地第一条记录天然认定为官方初盘。

## 10. 中国竞彩官方赔率能力

最新已保存官方快照来源：

`https://webapi.sporttery.cn/gateway/uniform/football/getMatchListV1.qry?clientCode=3001`

快照 `fetchedAt = 2026-08-08T11:47:28.063Z`。真实 `subMatchList[].oddsList` 包含：

|poolCode|含义|本次实际情况|
|---|---|---|
|HAD|胜平负|有 `h/d/a` 数值，例如 5.15 / 4.75 / 1.38|
|HHAD|让球胜平负|有 `goalLine` 和 `h/d/a`，例如 +1.00，2.58 / 4.05 / 2.02|
|CRS|比分|玩法存在；抽查赔率字段为空|
|TTG|总进球|玩法存在；抽查赔率字段为空|
|HAFU|半全场|玩法存在；抽查赔率字段为空|

当前官方 provider 只从 `poolList` 提取玩法类型，不消费 `oddsList`，因此官方价尚未进入赔率数据库或 UI。

未来必须明确：

- `sourceType = SPORTTERY`：中国体育彩票官方赔率，仅附属于对应 OfficialMarketEntry。
- `sourceType = BOOKMAKER`：海外博彩公司赔率，附属于 Match/fixture/bookmaker。

两者语义、更新时间、可售状态和市场规则不同，不能混成同一家公司或同一赔率曲线。

## 11. 建议的数据职责边界

```text
Match（比赛实体与状态）
├─ OfficialMarketEntry（竞彩/北单官方资格）
│  └─ SPORTTERY 官方赔率（HAD/HHAD/...）
└─ BOOKMAKER Odds
   ├─ PRE_MATCH（具名 bookmaker）
   └─ LIVE（独立聚合源；仅在源可证明时才带 bookmaker）
```

“是否为竞彩/北单”只能由 OfficialMarketEntry 决定；“某公司是否有赔率”由 Odds 数据决定。赔率缺失不能改变官方赛事身份，海外公司有赔率也不能让一场普通 Match 自动进入竞彩/北单。

## 12. 建议同步频率（仅方案，不启动任务）

这是产品所需的目标频率，不代表当前 Free 套餐可以执行：

|距开赛时间|建议频率|目的|
|---|---|---|
|> 6 小时|60–120 分钟|低成本基线快照|
|2–6 小时|30 分钟|捕获早期方向变化|
|30 分钟–2 小时|10–15 分钟|形成有效临场趋势|
|开赛前 30 分钟|3–5 分钟|捕获临场主变盘|
|LIVE|30–60 秒，仅对 active LIVE 且仅在独立额度允许时|滚球主盘；必须尊重 suspended/main|

实际实施还应按 OfficialMarketEntry matched active 集合、距开赛时间、市场优先级和 bookmaker 白名单调度，而不是扫描所有 API 比赛或所有冷门市场。

## 13. 每日 API 请求量与套餐现实性

`/status` 实测：

- plan：Free，active
- `limit_day = 100`
- 审计请求后的账户计数：current 37
- 同次响应头：daily remaining 63，minute limit 10，minute remaining 7

请求量估算：

1. 按日期全量分页：08-08 为 66 页，08-09 为 47 页，一次完整业务窗口快照需 **113 请求**。一次就超过每日 100。
2. 按当前 matched active fixture 单场查询：约 98 请求/完整快照；每日最多完成约一次，无法形成有效变盘曲线，而且还会挤占比赛和实时状态同步额度。
3. API 一次响应已嵌套多个 bookmaker 和 bet，不需要按“每家公司×每市场”单独请求。若错误地逐公司逐市场调用，按 98 场×14 家×3 核心市场估算会达到 4,116 次/快照，更不可行。
4. 即便用最保守的分层频率，一天多个赛前快照也会达到数百至数千请求；LIVE 每分钟连续 12 小时也需 720 请求。

结论：**当前 Free 套餐明显不够，甚至无法完成两个自然日赔率的一次全量分页。** 在不升级套餐或引入更适合的批量/推送赔率源前，不应启动高频赔率同步。

## 14. 赔率页面需求支持矩阵

这里按“当前真实数据源 + 当前落库链路”判断，不因 UI 已画出组件而假定数据存在。

|UI需求|判断|原因|
|---|---|---|
|即时欧赔|PARTIAL|原始 API 有 Match Winner，但 active 数据库覆盖 0，且缓存/时间戳不可靠|
|初盘|NOT_SUPPORTED|API 响应未给 opening 标识；本地没有可信首个快照|
|即时盘|PARTIAL|原始快照可作为当前盘，但现有链路不能证明新鲜度|
|变化幅度|NOT_SUPPORTED|没有可靠的同身份连续快照|
|凯利指数|NOT_SUPPORTED|原始响应和当前模型无 Kelly；也没有合格的概率/完整赔率计算链路|
|返还率|PARTIAL|完整 1X2 快照可计算，但当前 active 无数据且 selection 结构未保真|
|亚洲盘|PARTIAL|原始 API 支持，当前产品覆盖 0|
|大小球|PARTIAL|原始 API 支持，当前产品覆盖 0|
|走势图|PARTIAL|前端图表和多行表结构具备雏形，但现有历史数据失真、active 无数据|
|具名公司滚球走势|NOT_SUPPORTED|实测 LIVE 响应无 bookmaker 维度|
|体彩官方胜平负/让球胜平负|PARTIAL|官方快照有值，当前代码尚未消费/落库|

## 15. 三个重点判断

### A. API-Football 能否继续作为赛事基础数据源？

**可以。** 这与前序 Match、Team Identity、Matcher 和实时状态验收一致，本轮未改变该结论。

### B. API-Football 能否同时作为本产品主要赔率数据源？

**当前不能作为唯一、主要赔率源。** 原始市场丰富，但当前账户额度不足、日期分页成本过高、live 无具名 bookmaker、API 不直接提供历史序列，而且当前代码只取第一页并丢失关键市场身份与时间信息。

如果未来升级到足够额度，它可以作为赛前博彩公司快照的一个重要来源；仍需重写同步与数据契约，并单独评估每场真实覆盖、更新延迟和使用许可。

### C. 是否需要第二赔率数据源？

**需要。** 所需类型应是：

- 能按 fixture 批量返回主流公司的 1X2、亚洲让球、大小球；
- 有稳定 bookmaker/market/selection/line 标识；
- 提供源端更新时间，最好提供历史快照或推送/增量接口；
- 若需要具名公司滚球，必须明确返回 bookmaker 维度；
- 调用额度、授权条款和商用展示许可满足高频采集；
- 中国体彩官方赔率仍由 Sporttery 独立提供，不由第二海外赔率源代替。

本轮不选择、不替换数据源。

## 16. 当前 UI 哪些模块有真实数据支持

- **有接口/组件骨架但当前无 active 数据：** `OddsTrendChart`、`LiveMarketCenter`、赔率历史接口。
- **读取旧空表：** 比赛列表/详情中的 legacy `Odds`、`Handicap` 视图，`OddsCharts`。
- **静态或 Mock 残留：** 旧 `MatchDetail`、Dashboard `OddsTrendAnalysis`、`MarketOverview`。
- **尚未开发：** 欧赔中心、亚盘中心、大小球中心三个路由。

因此当前没有一个面向活跃官方赛事的赔率 UI 模块可以被认定为“真实数据完整支持”。

## 17. 最小下一阶段方案

下一阶段仍应先做数据层设计评审，不直接做页面：

1. 确定第二赔率源或 API-Football 套餐/额度，拿 20 场官方赛事做逐场原始覆盖与更新时间验收。
2. 冻结赔率数据契约：`sourceType`、`phase`、bookmaker、market、line、selection、snapshot、sourceUpdatedAt、capturedAt、main/suspended。
3. 明确三条独立输入：Sporttery 官方赔率、Bookmaker PRE_MATCH、聚合或具名 LIVE；禁止互相冒充。
4. 设计幂等快照键和新鲜度规则，再评审 Prisma 变更；本轮不改 Prisma。
5. 先实现一个只读诊断同步，以 1X2/亚洲主盘/大小球主盘和少数主流 bookmaker 为范围，验证覆盖、额度和历史曲线质量。
6. 数据验收通过后再接赔率页面，并移除或隔离静态 Mock UI。

## 18. 风险

- **额度风险：** 当前一次完整日期分页已超过日限额。
- **覆盖风险：** 原始 API 有市场不等于每个官方 fixture 都有市场；尚未获得全量分页覆盖率。
- **新鲜度风险：** 当前同日永久缓存和丢弃 source update 会把旧值误标为即时。
- **数据污染风险：** 市场折叠及错误比较键已经产生 34,791 行集中于一场比赛的异常历史。
- **语义风险：** PRE_MATCH 具名 bookmaker 与 LIVE 聚合赔率结构不同。
- **官方/海外混源风险：** Sporttery 与 bookmaker 若无 sourceType，会错误比较或展示。
- **初盘误判风险：** 本地第一次抓到的值不一定是真正开盘价。
- **授权风险：** 进入商用展示前还需单独确认各赔率源的缓存、再分发与展示条款。
- **UI 诚信风险：** 静态组件目前可能让用户误以为固定数组是实时赔率。

## 19. 审计证据摘要

- 当前 active 官方 Match 的 `OddsHistory/Odds/Handicap` 均为 0。
- 全库 `OddsHistory` 34,791 行全部属于一场旧比赛，无法代表当前覆盖。
- `/odds` 两天第一页均 HTTP 200，分页分别 66 和 47 页。
- `/odds/live` HTTP 200、返回 92 场，结构无 bookmaker 字段。
- `/status` HTTP 200，Free 计划、日限额 100。
- Sporttery 最新保存快照真实包含 `oddsList`，HAD/HHAD 有赔率值。

## 20. 本轮未修改代码证明

- 本轮对项目源码、Prisma schema、前端、Match、Matcher、实时同步和已有赔率逻辑只做读取，没有执行写入或格式化命令。
- 未启动赔率同步 V2，未创建赔率数据，未使用 Mock 或随机数填充赔率。
- 项目目录没有 Git 元数据，`git status` 返回“not a git repository”，因此无法提供 Git diff 作为证明。
- 本轮唯一新增文件是本审计报告：`docs/odds-data-source-audit.md`。
- 因无业务代码变更，本轮未执行 build；这不是实现验收轮。

## 21. 最终建议

暂停赔率页面开发。先完成“赔率源与数据契约决策”：保留 API-Football 为赛事基础源；Sporttery 作为独立官方竞彩赔率源；选择或采购满足批量、历史/增量、具名 bookmaker、主流三市场和商用授权要求的第二赔率源。只有在 20 场官方样本覆盖率、更新时间、额度预算和历史快照正确性验收后，才进入赔率同步 V2。
