# Odds Data Contract V2 数据契约设计

设计与验证日期：2026-08-08（Asia/Shanghai）  
阶段状态：契约与只读 Preview 已完成；未执行 Prisma migration、未启动定时同步、未修改赔率页面、未写入赔率数据、未删除 Legacy 数据。

## 0. 阶段结论

Odds V2 采用“一个时间点的一家公司/来源、一个市场、一个盘口线、完整 selections”为最小 Snapshot。来源、供应商和比赛阶段正交建模：

```text
OddsSourceType + provider + OddsPhase
  SPORTTERY    + SPORTTERY    + PRE_MATCH
  BOOKMAKER    + API_FOOTBALL + PRE_MATCH
  LIVE_AGGREGATED + API_FOOTBALL + LIVE
```

未来具名滚球源使用 `BOOKMAKER + <provider> + LIVE` 即可表达；只有供应商响应能证明 bookmaker 身份时才允许携带 bookmaker。当前 API-Football LIVE 强制为 `LIVE_AGGREGATED` 且 `bookmaker = null`。

本轮新增的是独立 `odds-v2` 后端模块。它不 import 旧 `Odds`、`Handicap`、`OddsHistory`、旧 odds adapter 或带 Mock 回退的 `ProviderFactory`。

## 1. Odds V2 整体数据模型

```text
Match ───────────────────────────────┐
  │                                  │
  ├─ OfficialMarketEntry(JINGCAI)    │
  │    └─ SPORTTERY OddsSnapshot     │
  │         └─ OddsSelection[]       │
  │                                  │
  └─ BOOKMAKER/LIVE OddsSnapshot ────┘
       ├─ Bookmaker?                 
       ├─ marketKey + lineKey        
       └─ OddsSelection[]            
```

Snapshot 是历史核心，Selection 是某一 Snapshot 内的完整结果集合。以 `MATCH_WINNER` 为例，一个 Snapshot 包含 `HOME/DRAW/AWAY` 三个 Selection；以大小球为例，同一个 `lineKey=2.5` Snapshot 包含 `OVER/UNDER`。

稳定价格点 Identity 为：

```text
sourceType + provider + phase + matchId
+ bookmakerId + marketKey + lineKey + selectionKey
```

物理建模采用 Snapshot 聚合 selections，因此 Snapshot identity 截止到 `lineKey`，单个价格点 identity 是 `snapshot identity + selectionKey`。SPORTTERY 还必须加入 `officialMarketEntryId`，以保证未匹配 Match 的竞彩条目仍有独立身份。

Preview 中尚未绑定 Match 的 API fixture 使用 `FIXTURE:<fixtureId>` 作为隔离 identity，避免多个 `matchId=null` 的结果碰撞；正式持久化 BOOKMAKER/LIVE 数据前仍应先绑定 Match。

## 2. Source 设计

`OddsSourceType`：

- `SPORTTERY`：中国体育彩票官方赔率；只绑定 JINGCAI OfficialMarketEntry。
- `BOOKMAKER`：可证明 bookmaker 身份的公司赔率。
- `LIVE_AGGREGATED`：不能证明 bookmaker 身份的滚球聚合赔率。

`provider` 是独立字符串，例如 `SPORTTERY`、`API_FOOTBALL`、未来的 `SECOND_ODDS_PROVIDER`。sourceType 表达数据性质，provider 表达谁提供数据，两者不混用。

不新增 `BOOKMAKER_PREMATCH` 作为 sourceType，因为它由 `BOOKMAKER + PRE_MATCH` 无歧义表达；未来具名滚球也可由 `BOOKMAKER + LIVE` 表达，不需要破坏枚举正交性。

## 3. Phase 设计

`OddsPhase` 只有：

- `PRE_MATCH`
- `LIVE`

Phase 是 Snapshot identity 的强组成部分。查询历史时必须指定 Phase；前端走势图不得把 PRE_MATCH 和 LIVE 接成一条连续曲线。

## 4. Bookmaker 设计

V2 Bookmaker 的供应商级身份为 `provider + externalBookmakerId`：

```ts
type Bookmaker = {
  id: bigint;
  provider: string;
  externalBookmakerId: string;
  name: string;
  normalizedName: string;
  active: boolean;
}
```

本轮只保存供应商内身份，不做 Bet365 跨供应商自动合并。未来可增加 canonical bookmaker 映射表，经人工或规则确认后关联；不得只凭名称近似自动合并。

约束：

- `SPORTTERY`：bookmaker 必须为空。
- `LIVE_AGGREGATED`：bookmaker 必须为空。
- `BOOKMAKER`：bookmaker 必须存在。

## 5. Market 设计

Canonical Market 最低集合：

- `MATCH_WINNER`
- `ASIAN_HANDICAP`
- `OVER_UNDER`
- `BOTH_TEAMS_SCORE`
- `DOUBLE_CHANCE`
- `CORRECT_SCORE`
- `HALF_TIME_FULL_TIME`
- `HANDICAP_RESULT`

Sporttery 独立 Market：

- `SPORTTERY_HAD`
- `SPORTTERY_HHAD`
- `SPORTTERY_CRS`
- `SPORTTERY_TTG`
- `SPORTTERY_HAFU`

未知或未批准映射的 API-Football bet 不再压成 `RESULT`，而是保留为 `API_FOOTBALL_BET_<betId>`，同时保存 `providerMarketId/providerMarketName`。例如 `Asian Handicap (1st Half)` 不映射成全场 `ASIAN_HANDICAP`，避免不同结算范围污染同一曲线。

`SPORTTERY_HAD` 与 `MATCH_WINNER` 可以由 UI 并列比较，但 source 与 market identity 永远不同，不能把体彩官方价标为 Bet365 欧赔。

## 6. Selection 设计

```ts
type OddsSelectionV2Dto = {
  selectionKey: string;
  selectionLabel: string;
  odds: number | null;
  handicap: string | null;
  main: boolean | null;
  suspended: boolean | null;
}
```

常见 Selection：

|Market|Selection keys|
|---|---|
|MATCH_WINNER / SPORTTERY_HAD / HHAD|HOME, DRAW, AWAY|
|OVER_UNDER|OVER, UNDER|
|BOTH_TEAMS_SCORE|YES, NO|
|DOUBLE_CHANCE|HOME_OR_DRAW, HOME_OR_AWAY, DRAW_OR_AWAY|
|CORRECT_SCORE|1-0, 2-0, 2-1...|

空字符串、`"null"`、`undefined` 不会变成盘口值。赔率解析失败时为 `null`，绝不生成 0。只有真实值存在时 Adapter 才产生可用 Sporttery HAD/HHAD Snapshot。

## 7. Line 设计

Snapshot 同时保存：

- `lineValue`：可比较的 Decimal/number，例如 `-0.75`、`2.5`。
- `lineRaw`：供应商原始文本，例如 `-0.75`、`Home -0.75`。
- `lineKey`：标准 identity，例如 `-0.75`、`2.5`；无盘口为 `NO_LINE`。

不同 `lineKey` 必须形成不同 Snapshot identity。`-0.5`、`-0.75` 和 `-1` 不能互相覆盖；大小球 `2.5`、`2.75`、`3` 同理。

API-Football 有时把盘口嵌在 selection value 中而不是 `handicap` 字段，V2 Adapter 会提取数值作为 lineKey，同时保留原始 selectionLabel 和标准化 selection handicap。

## 8. Snapshot 设计

当前只读 DTO：

```ts
type OddsSnapshotV2Dto = {
  identityKey: string;
  matchId: number | null;
  officialMarketEntryId: number | null;
  fixtureId: string | null;
  sourceType: OddsSourceType;
  provider: string;
  phase: OddsPhase;
  bookmaker: OddsBookmakerDto | null;
  marketKey: string;
  providerMarketId: string | null;
  providerMarketName: string;
  lineValue: number | null;
  lineRaw: string | null;
  lineKey: string;
  capturedAt: string;
  sourceUpdatedAt: string | null;
  freshnessStatus: "CURRENT" | "STALE" | "UNKNOWN";
  freshnessThresholdSeconds: number;
  isFresh: boolean;
  payloadHash: string;
  selections: OddsSelectionV2Dto[];
}
```

每次未来采集批次对每个 bookmaker/market/line 生成一个 Snapshot。`payloadHash` 用于检测相同 payload，但不能单独全局唯一：相同赔率在不同采集时间仍可能需要保留为心跳证据。

## 9. 两个时间与新鲜度设计

- `sourceUpdatedAt`：源明确给出的更新时间；没有则为 `null`，禁止伪造。
- `capturedAt`：系统实际取得原始 payload 的时间。只读转换已保存快照时必须沿用原快照 `fetchedAt`，不能使用 Preview 执行时间。

`isFresh/freshnessStatus` 是查询时的派生状态，不建议永久存成不会变化的事实。DTO 仍返回它们。建议阈值配置：

|场景|默认阈值|
|---|---:|
|LIVE|120 秒|
|开赛前 30 分钟内|600 秒|
|30 分钟–2 小时|1,200 秒|
|2–6 小时|3,600 秒|
|>6 小时|10,800 秒|

判断时优先检查 `sourceUpdatedAt`；源不提供时使用 `capturedAt`，同时 UI 应能显示“源更新时间未知”。具体阈值进入配置，不硬编码在页面。

## 10. 开盘、即时盘与历史曲线规则

- `FIRST_CAPTURED`：系统最早捕获到的合格 Snapshot。
- `SOURCE_OPENING`：只有供应商明确标记 opening 才能使用。
- 未获得 `SOURCE_OPENING` 时，UI 文案只能写“首次采集”，不能写“初盘”。
- `CURRENT`：当前时间仍在阈值内且 Snapshot 未 suspended；否则为 `STALE`。

历史曲线查询必须固定：sourceType、provider、phase、match、bookmaker、marketKey、lineKey、selectionKey。Bet365 与 Pinnacle、PRE_MATCH 与 LIVE、`-0.5` 与 `-0.75` 均不得混线。lineKey 的切换应作为独立的盘口变化事件展示，不应伪造成同一赔率线跳动。

## 11. Sporttery Adapter 转换结果

只读 Preview：`POST /admin/odds-v2/sporttery/preview`

请求示例：

```json
{ "businessDate": "2026-08-08", "sampleSize": 5 }
```

真实结果：

|指标|数量|
|---|---:|
|当前已保存原始快照内比赛|20|
|成功绑定 JINGCAI OfficialMarketEntry|20|
|HAD 有效|18|
|HHAD 有效|20|
|CRS 有效|0|
|TTG 有效|0|
|HAFU 有效|0|
|HAD/HHAD 可用 Snapshot|38|

这里的 20 是当前官方销售 feed 快照数量，不是业务日永久 OfficialMarketEntry 总量。Preview 不删除或更新已确认官方条目。

CRS/TTG/HAFU 条目存在但赔率为空，因此没有生成 0，也没有生成可用 Snapshot。Sporttery Snapshot 只通过 `marketType=JINGCAI + businessDate + officialCode` 绑定 OfficialMarketEntry，不会复制到 BEIDAN。

## 12. 五场 Sporttery 完整样本

以下为真实快照随机抽样；顺序不具有业务优先级。赔率顺序均为 `HOME / DRAW / AWAY`。

|官方编号|比赛|matchId / fixtureId|HAD|HHAD line|HHAD|
|---|---|---|---|---:|---|
|周六020|蒙彼利埃 vs 第戎|1572 / 1552427|1.69 / 3.26 / 4.35|-1|3.45 / 3.25 / 1.88|
|周六017|吉马良斯 vs 阿罗卡|1437 / 1575454|1.75 / 3.35 / 3.85|-1|3.50 / 3.40 / 1.82|
|周六025|博塔弗戈 vs 弗鲁米嫩塞|1684 / 1492321|2.35 / 3.00 / 2.70|-1|5.45 / 3.90 / 1.45|
|周六023|格雷米奥 vs 圣保罗|1580 / 1492326|2.30 / 2.75 / 3.02|-1|5.50 / 3.68 / 1.48|
|周六014|米亚尔比 vs 埃尔夫斯堡|1278 / 1494237|2.36 / 3.20 / 2.55|-1|5.30 / 4.00 / 1.45|

Sporttery 原始 `updateDate/updateTime` 为空，所以 `sourceUpdatedAt=null`。最终实现已使用已保存快照的 `fetchedAt` 作为 capturedAt；旧快照会自然判为 STALE。

## 13. API-Football PRE_MATCH V2 样本

只读 Preview：`POST /admin/odds-v2/api-football/prematch/preview`

```json
{ "fixtureIds": ["1492321"] }
```

限制为 1–5 个 fixture，每个 fixture 一次请求；不翻日期全量分页，不启动同步。

fixture 1492321 实测：

- `status=OK`
- 14 家 bookmaker
- 934 个 bookmaker/market/line Snapshot（包含大量扩展市场与多盘口线）
- 保留 bookmakerId/name、betId/name、selection、odd、handicap、main、suspended、source update。

核心样本：

|bookmaker|market|line|selections|sourceUpdatedAt|状态|
|---|---|---:|---|---|---|
|10Bet (id=1)|MATCH_WINNER|NO_LINE|HOME 2.28 / DRAW 3.25 / AWAY 3.10|2026-08-08T12:11:21Z|STALE|
|10Bet|ASIAN_HANDICAP|-0.5|HOME 2.20 / AWAY 1.62|同上|STALE|
|10Bet|ASIAN_HANDICAP|0|HOME 1.62 / AWAY 2.20|同上|STALE|
|10Bet|OVER_UNDER|1.5|OVER 1.33 / UNDER 3.25|同上|STALE|

实测还证明一个 fixture 的赔率结构远大于“三个核心市场”：未知 bet 使用 provider-specific key 保真，不再压缩为 `RESULT`。Preview 不写库。

## 14. API-Football LIVE V2 样本

只读 Preview：`POST /admin/odds-v2/api-football/live/preview`

```json
{ "fixtureIds": [], "sampleSize": 1 }
```

空 fixtureIds 表示从一次 `/odds/live` 响应中取前 N 个结果做小样本转换；提供 fixtureIds 时只保留指定比赛。实测源返回 140 场，抽查 fixture 1565446 生成 90 个 market/line Snapshot。

验证结果：

- `sourceType=LIVE_AGGREGATED`
- `provider=API_FOOTBALL`
- `phase=LIVE`
- `bookmaker=null`
- 保留 market id/name、selection、odds、handicap、main、suspended、update。
- 样本源更新时间为 `2026-08-08T12:38:20Z`，执行时已超过 LIVE 120 秒阈值，正确标为 STALE。
- 样本中的 `Asian Handicap (1st Half)` 保留为 `API_FOOTBALL_BET_17`，没有冒充全场 ASIAN_HANDICAP。
- 样本 selection 的 `suspended=true`、`main=true/false` 均原样保留。

该路径不会产生 Bet365 LIVE、Pinnacle LIVE 等无法证明的身份。

## 15. Prisma Schema 草案（仅评审，未应用）

```prisma
enum OddsV2SourceType {
  SPORTTERY
  BOOKMAKER
  LIVE_AGGREGATED
}

enum OddsV2Phase {
  PRE_MATCH
  LIVE
}

model BookmakerV2 {
  id                  BigInt   @id @default(autoincrement())
  provider            String
  externalBookmakerId String
  name                String
  normalizedName      String
  active              Boolean  @default(true)
  createdAt           DateTime @default(now()) @db.Timestamptz(3)
  updatedAt           DateTime @updatedAt @db.Timestamptz(3)
  snapshots           OddsSnapshotV2[]

  @@unique([provider, externalBookmakerId])
  @@index([normalizedName])
  @@index([active, provider])
}

model OddsMarketDefinitionV2 {
  id               BigInt            @id @default(autoincrement())
  provider         String
  sourceType       OddsV2SourceType
  phase            OddsV2Phase
  externalMarketId String
  externalName     String
  marketKey        String
  active           Boolean           @default(true)
  createdAt        DateTime          @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime          @updatedAt @db.Timestamptz(3)

  @@unique([provider, sourceType, phase, externalMarketId])
  @@index([marketKey, active])
}

model OddsSnapshotV2 {
  id                      BigInt            @id @default(autoincrement())
  matchId                 Int?
  officialMarketEntryId   Int?
  fixtureId               String?
  sourceType              OddsV2SourceType
  provider                String
  phase                   OddsV2Phase
  bookmakerId             BigInt?
  marketKey               String
  providerMarketId        String?
  providerMarketName      String
  lineValue               Decimal?          @db.Decimal(10, 4)
  lineRaw                 String?
  lineKey                 String
  identityHash            String
  capturedAt              DateTime           @db.Timestamptz(3)
  sourceUpdatedAt         DateTime?          @db.Timestamptz(3)
  freshnessThresholdSecs  Int
  payloadHash             String
  createdAt               DateTime           @default(now()) @db.Timestamptz(3)
  bookmaker               BookmakerV2?       @relation(fields: [bookmakerId], references: [id])
  selections              OddsSelectionV2[]

  @@unique([identityHash, capturedAt])
  @@index([matchId, sourceType, phase, marketKey, capturedAt])
  @@index([officialMarketEntryId, marketKey, capturedAt])
  @@index([bookmakerId, marketKey, lineKey, capturedAt])
  @@index([fixtureId, provider, capturedAt])
  @@index([identityHash, payloadHash, capturedAt])
  @@index([capturedAt])
}

model OddsSelectionV2 {
  id             BigInt          @id @default(autoincrement())
  snapshotId     BigInt
  selectionKey   String
  selectionLabel String
  odds           Decimal?        @db.Decimal(12, 5)
  handicap       String?
  main           Boolean?
  suspended      Boolean?
  snapshot       OddsSnapshotV2  @relation(fields: [snapshotId], references: [id], onDelete: Cascade)

  @@unique([snapshotId, selectionKey])
  @@index([selectionKey, snapshotId])
}
```

迁移前还需加入 Match 和 OfficialMarketEntry relation，并通过应用校验或数据库 CHECK 保证：SPORTTERY 必须有 `officialMarketEntryId` 且 bookmaker 为空；BOOKMAKER 必须有 bookmaker；LIVE_AGGREGATED bookmaker 必须为空。草案不修改现有 Prisma 文件。

`isFresh` 不建议存储，因为它会随时间自动变化；存 `capturedAt/sourceUpdatedAt/threshold`，查询时计算 DTO 的 `isFresh`。`identityHash` 是规范化 identity 的 SHA-256，避免超长复合唯一索引。

## 16. 未来 API Contract

### `GET /matches/:matchId/odds`

返回每个 identity 的最新 Snapshot，不返回全历史。建议参数：

```text
sourceType, provider, phase, bookmakerId, marketKey, lineKey,
includeStale=false, includeSuspended=false
```

响应为 `CurrentOddsDto`：

```ts
type CurrentOddsDto = {
  matchId: number;
  generatedAt: string;
  snapshots: OddsSnapshotV2Dto[];
}
```

### `GET /matches/:matchId/odds/history`

必须指定 `sourceType + provider + phase + marketKey + selectionKey + from + to`；BOOKMAKER 还必须指定 bookmaker，带盘口市场必须指定 lineKey。支持 cursor/pageSize，默认 100、最大 500；单次时间范围建议最多 7 天，禁止一次返回比赛全部赔率历史。

响应为 `OddsHistorySeriesDto`，只含一个稳定 identity/selection 的 points。

### `GET /matches/:matchId/sporttery-odds`

只返回与该 Match 关联的 JINGCAI OfficialMarketEntry 官方价；不得返回或复制 BEIDAN。响应 `SportteryOddsDto` 包含 officialMarketEntryId、officialCode 和 SPORTTERY snapshots。

## 17. UI DTO 草案

### CurrentOddsDto

用于即时赔率卡片；必须携带 freshness、phase、sourceType、provider、bookmaker、line、sourceUpdatedAt/capturedAt。UI 只有 `freshnessStatus=CURRENT` 才能标“即时”。

### OddsHistorySeriesDto

用于单一 identity 的走势：

```ts
type OddsHistorySeriesDto = {
  identity: { sourceType; provider; phase; matchId; bookmaker; marketKey; lineKey };
  selectionKey: string;
  page: number;
  pageSize: number;
  total: number;
  points: Array<{ snapshotId; odds; capturedAt; sourceUpdatedAt; freshnessStatus }>;
}
```

### SportteryOddsDto

```ts
type SportteryOddsDto = {
  officialMarketEntryId: number;
  matchId: number | null;
  officialCode: string;
  snapshots: OddsSnapshotV2Dto[];
}
```

UI 文案需支持 `首次采集`、`源开盘`、`即时`、`已过期`、`源更新时间未知`，不能用本地第一条数据冒充初盘。

## 18. 数据增长估算

假设每天 130 场，每场 5 家核心 bookmaker、3 个核心市场，每个 bookmaker/market 每天 30 个采集点：

```text
OddsSnapshot/day = 130 × 5 × 3 × 30 = 58,500
```

每个采集点三项核心市场 selection 数为 `3 + 2 + 2 = 7`：

```text
OddsSelection/day = 130 × 5 × 30 × 7 = 136,500
```

按 30 天：

- OddsSnapshot：1,755,000 / 月
- OddsSelection：4,095,000 / 月
- 合计主记录：约 5,850,000 / 月，不含索引和扩展盘口线。

如果亚洲盘和大小球每次保留多个 line，实际量会按 line 数成倍增加。API-Football 对单 fixture 实测产生 934 个全市场/全盘口 Snapshot，证明生产同步必须限制 canonical 市场、bookmaker 白名单和主盘策略。

PostgreSQL 适合该规模，但需要：

- `OddsSnapshotV2` 按 `capturedAt` 月分区；Selection 随 snapshot 分区或使用可控级联归档。
- 热数据 90 天保留在主库；3–12 个月转冷分区/压缩；更久按合规与复盘需求导出对象存储后删除在线明细。
- 当前最新盘使用独立 latest cache/materialized view，避免每次扫描历史。
- 避免给高基数字符串建立过多重复索引；先以查询计划验证上述复合索引。
- 时间序列大范围扫描可为 `capturedAt` 增加 BRIN；稳定 identity 查询保留 B-tree。

## 19. Legacy 与 Mock 隔离

### Legacy

- `Odds`、`Handicap`、`OddsHistory` 明确定义为 LEGACY。
- 旧 34,791 条异常 OddsHistory 不删除、不迁移、不参与 V2 查询。
- V2 module 没有引用旧 model/service/controller/adapter。
- 未来归档、清理或迁移必须是单独阶段，并要求逐条身份可证明；不能批量灌入 V2。

### Mock

- V2 Preview 直接使用明确真实 provider 配置，不调用 `ProviderFactory.getProvider()`，因此没有 Mock 自动回退。
- 本轮没有生成任何模拟赔率。
- 真实源无数据返回 `NO_ODDS_DATA`。
- 源请求失败返回 `SOURCE_ERROR`。
- 配额/429/limit 返回 `SOURCE_LIMITED`。
- 所有 Preview 明确返回 `writeDatabase=false`。

## 20. 第二赔率源必须满足的 Contract

进入供应商选择前，应要求候选源用同一批官方 fixture 证明：

1. 稳定 fixture identity，可与 Match/DataSource 绑定。
2. `provider + externalBookmakerId + bookmakerName`，且 bookmaker 身份可证明。
3. PRE_MATCH 与 LIVE 明确分离；若 LIVE 具名，响应必须逐 bookmaker 返回。
4. 稳定 market id/name，并能映射至少 MATCH_WINNER、ASIAN_HANDICAP、OVER_UNDER。
5. 完整 selection key/label/odds，不能只给 home/draw/away 三槽。
6. lineValue/lineRaw，多个盘口线不得覆盖。
7. `main`、`suspended` 或等价状态。
8. 源端 `sourceUpdatedAt`；最好提供 opening 标识、历史快照或增量/推送。
9. 批量 fixture 查询、分页规则、速率限制和可预算的高频额度。
10. 覆盖率、延迟、赛前临场和滚球更新频率可用 20 场样本量化验收。
11. 商用展示、缓存、再分发和历史存储授权明确。
12. 原始 payload 可审计，未知市场可保真保存而非丢弃。

第二源只补海外 bookmaker 赔率；Sporttery 仍是中国体彩官方价的独立权威来源。

## 21. 实现文件与验收

新增：

- `backend/src/modules/odds-v2/contracts/odds-v2.contract.ts`
- `backend/src/modules/odds-v2/adapters/odds-v2-adapter.utils.ts`
- `backend/src/modules/odds-v2/adapters/sporttery-odds.adapter.ts`
- `backend/src/modules/odds-v2/adapters/api-football-prematch-odds.adapter-v2.ts`
- `backend/src/modules/odds-v2/adapters/api-football-live-odds.adapter-v2.ts`
- `backend/src/modules/odds-v2/odds-v2-preview.service.ts`
- `backend/src/modules/odds-v2/odds-v2-preview.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`

修改：

- `backend/src/app.module.ts`：仅注册 OddsV2Module。

验证：

- NestJS/TypeScript build：PASS。
- Adapter 断言：PASS，包括多 line 不覆盖、上半场盘口不冒充全场、LIVE bookmaker=null、字符串 `null` 正规化。
- Sporttery 现有快照 Preview：PASS，20 场、HAD 18、HHAD 20、5 场样本。
- API-Football PRE_MATCH 少量 fixture Preview：PASS，未全量翻页。
- API-Football LIVE 单次小样本 Preview：PASS，未启动同步。
- Prisma schema：未修改；migration：未执行。
- 赔率页面：未修改；旧赔率数据：未删除、未迁移。

本阶段到此停止，等待第二赔率源/Prisma 草案评审确认后再进入下一步。
