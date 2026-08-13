# 第二赔率源供应商验证报告

评估日期：2026-08-08  
业务日期：2026-08-08  
候选供应商：Sportmonks Football API / Premium Odds Feed  
最终状态：`TOKEN_REQUIRED`  
执行模式：`AUDIT_ONLY`，数据库写入：`false`，外部请求数：`0`

> 结论边界：本机和项目环境均未配置 `SPORTMONKS_API_TOKEN` 或 `SPORTMONKS_TOKEN`。依赖真实账号、订阅套餐及实时响应的结论全部标记为 `NOT_TESTED_TOKEN_REQUIRED`。本文引用的供应商能力仅代表官方文档声明，不代表当前账号已经验证或具备权限。

## 1. Sportmonks 能力

官方端点目录提供赛事、Standard Pre-match、Standard Inplay、Premium Pre-match、Premium Updated Between 和 Premium Historical Odds。Premium 返回模型包含 fixture、market、bookmaker、selection、value、total/handicap、stopped 和多层更新时间，结构上可以映射 Odds Data Contract V2。Premium 是额外能力，是否覆盖目标赛事和目标公司必须由具体 Token/套餐验证。

文档依据：[端点目录](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints)、[Premium Odds](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/premium-odds-feed)、[全部 Premium Odds 字段](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/premium-odds-feed/premium-pre-match-odds/get-all-premium-odds)。

当前账号验证：`NOT_TESTED_TOKEN_REQUIRED`。

## 2. Token / 套餐

- 环境检查：三个候选变量均未配置。
- 认证：官方支持 query token 或 `Authorization` header；审计 Client 仅采用 header，避免 Token 进入 URL/日志。
- HTTP 401 表示未认证；403 表示当前套餐无权访问对应 feed；429 表示达到小时额度。
- 没有购买、升级或开通任何套餐。

依据：[Sportmonks Authentication](https://docs.sportmonks.com/v3/odds-api/getting-started/authentication)。当前结果：`TOKEN_REQUIRED`。

## 3. 20 场 fixture 匹配

要求的 5 场重叠 + 5 场仅竞彩 + 10 场仅北单在本业务日不可满足：已关联 Match 的唯一官方赛事中只有 1 场仅竞彩。实际采用 9 场重叠 + 1 场仅竞彩 + 10 场仅北单，保持 20 场总量并记录 `JINGCAI_ONLY_SHORTFALL=4`，没有制造样本。

| # | 分类 | 官方编号 | 联赛 | 主队 | 客队 | 开赛 UTC | Sportmonks fixture |
|---:|---|---|---|---|---|---|---|
| 1 | 重叠 | 周六001 / 26083-0058-A100189 | 日本职业联赛 | 大阪樱花 | 冈山绿雉 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 2 | 重叠 | 周六002 / 26083-0060-B100177 | 日本乙级联赛 | 大宫松鼠RB | 新潟天鹅 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 3 | 重叠 | 周六003 / 26083-0067-A54061 | 韩国职业联赛 | 安养FC | 大田市民 | 2026-08-08 10:55 | NOT_TESTED_TOKEN_REQUIRED |
| 4 | 重叠 | 周六004 / 26083-0070-A54065 | 韩国职业联赛 | 全北现代 | 济州SK | 2026-08-08 10:55 | NOT_TESTED_TOKEN_REQUIRED |
| 5 | 重叠 | 周六005 / 26083-0069-A54064 | 韩国职业联赛 | 金泉尚武 | 首尔FC | 2026-08-08 10:55 | NOT_TESTED_TOKEN_REQUIRED |
| 6 | 仅竞彩 | 周六025 | 巴西甲级联赛 | 博塔弗戈 | 弗鲁米嫩塞 | 2026-08-09 00:00 | NOT_TESTED_TOKEN_REQUIRED |
| 7 | 仅北单 | 26083-0052-B100173 | J2联赛 | 北海道札幌冈萨多 | 德岛漩涡 | 2026-08-08 05:40 | NOT_TESTED_TOKEN_REQUIRED |
| 8 | 仅北单 | 26083-0053-B100174 | J2联赛 | 八户云罗里 | 富山胜利 | 2026-08-08 09:25 | NOT_TESTED_TOKEN_REQUIRED |
| 9 | 仅北单 | 26083-0054-B100179 | J2联赛 | 藤枝MYFC | 仙台七夕 | 2026-08-08 09:25 | NOT_TESTED_TOKEN_REQUIRED |
| 10 | 仅北单 | 26083-0055-A100184 | J1联赛 | 柏太阳神 | 水户蜀葵 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 11 | 仅北单 | 26083-0056-A100185 | J1联赛 | FC东京 | 町田泽维亚 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 12 | 仅北单 | 26083-0057-A100187 | J1联赛 | 名古屋鲸 | 清水心跳 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 13 | 仅北单 | 26083-0059-A100191 | J1联赛 | 福冈黄蜂 | 神户胜利船 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 14 | 仅北单 | 26083-0061-B100178 | J2联赛 | 磐田喜悦 | 秋田蓝色闪电 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 15 | 仅北单 | 26083-0062-B100181 | J2联赛 | 大分三神 | 湘南海洋 | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 16 | 仅北单 | 26083-0063-B100182 | J2联赛 | 宫崎特格瓦嘉洛 | 横滨FC | 2026-08-08 09:55 | NOT_TESTED_TOKEN_REQUIRED |
| 17 | 重叠补位 | 周六006 / 26083-0081-B51567 | 挪威超级联赛 | 瓦勒伦加 | 博德闪耀 | 2026-08-08 11:55 | NOT_TESTED_TOKEN_REQUIRED |
| 18 | 重叠补位 | 周六007 / 26083-0084-B102754 | 英格兰联赛杯 | 女王公园巡游者 | 米尔沃尔 | 2026-08-08 12:55 | NOT_TESTED_TOKEN_REQUIRED |
| 19 | 重叠补位 | 周六008 / 26083-0085-B52708 | 瑞典超级联赛 | 厄尔格里特 | AIK索尔纳 | 2026-08-08 12:55 | NOT_TESTED_TOKEN_REQUIRED |
| 20 | 重叠补位 | 周六009 / 26083-0111-B102768 | 英格兰联赛杯 | 西汉姆联 | 朴次茅斯 | 2026-08-08 13:55 | NOT_TESTED_TOKEN_REQUIRED |

预置映射原则：请求 2026-08-08 与 2026-08-09 两个自然日；先用主队 identity + 客队 identity + UTC 时间 ±15 分钟，联赛只用于多候选消歧；不做模糊强绑，不写 `ProviderFixtureMapping` 表。真实命中率：`NOT_TESTED_TOKEN_REQUIRED`。

## 4. Bookmaker 覆盖

Premium 响应公开字段含 `bookmaker_id` 且可 include bookmaker；真实可用公司数量、名称、目标亚洲公司覆盖和每场一致性均为 `NOT_TESTED_TOKEN_REQUIRED`。不能把官网整体宣称的公司规模等同于当前套餐或这 20 场的覆盖。

## 5. 1X2

适配器仅把精确市场名 `Fulltime Result`、`Match Winner`、`3Way Result`、`1X2` 归一为 `MATCH_WINNER`，selection 映射 HOME/DRAW/AWAY。实际 20 场覆盖：`NOT_TESTED_TOKEN_REQUIRED`。

## 6. 亚洲让球

精确 `Asian Handicap` 映射为 `ASIAN_HANDICAP`，盘口优先读 `handicap`，保留 `lineRaw` 并标准化 `lineValue/lineKey`。不同选择的让球符号、主盘标识及目标公司可用性：`NOT_TESTED_TOKEN_REQUIRED`；因此尚不能确认能否稳定重建成对盘口。

## 7. 大小球

`Goals Over/Under`、`Over/Under`、`Total Goals` 映射为 `OVER_UNDER`，盘口读 `total`，selection 映射 OVER/UNDER。实际覆盖和盘口完整性：`NOT_TESTED_TOKEN_REQUIRED`。

## 8. Opening

官方 Premium 文档称记录 opening odds 及后续变化，但当前公开单条字段没有可靠 `is_opening` 标识。正式接入前必须用历史端点验证“最早记录是否必然等价于开盘”，本轮不自行推断。结果：`NOT_TESTED_TOKEN_REQUIRED`。

## 9. 历史赔率

官方文档称赛前历史在比赛开始后最多保留 7 天，支持 `history` include、全量历史和时间区间更新端点。历史记录公开包含 `odd_id`、`value`、`bookmaker_update`。实际深度、连续性、分页量以及可否稳定转换 `OddsHistorySeriesDto`：`NOT_TESTED_TOKEN_REQUIRED`。

依据：[全部历史赔率](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/premium-odds-feed/premium-pre-match-odds/get-all-historical-odds)、[Premium Updated Between](https://docs.sportmonks.com/v3/endpoints-and-entities/endpoints/premium-odds-feed/premium-pre-match-odds/get-updated-premium-odds-between-time-range)。

## 10. LIVE

官方 Standard Inplay 响应保留 `bookmaker_id`，可 include bookmaker，因此数据模型上可以使用 `sourceType=BOOKMAKER`、`phase=LIVE`，而不是匿名聚合；但官方教程同时说明免费套餐无权限，并称当前 Live bookmaker 仅 bet365。当前账号权限、目标赛事覆盖和实时性均为 `NOT_TESTED_TOKEN_REQUIRED`。

依据：[Live (Inplay) Odds](https://docs.sportmonks.com/v3/tutorials-and-guides/tutorials/odds-and-predictions/live-inplay-odds)。

## 11. sourceUpdatedAt

推荐确定性优先级：`latest_bookmaker_update` → `updated_at` → `null`。`capturedAt` 始终使用系统抓取时刻，绝不拿它冒充源更新时间。官方把 `latest_bookmaker_update` 定义为 bookmaker 最新更新时间；适配器已按此实现，但真实格式/空值率为 `NOT_TESTED_TOKEN_REQUIRED`。

## 12. 新鲜度

文档层面 Premium 比 Standard 更新更快，Live 为秒级更新；真实延迟必须用 `capturedAt - sourceUpdatedAt` 分布验证，不能只看请求成功。本轮 20 场 P50/P95、空时间戳率和陈旧率：`NOT_TESTED_TOKEN_REQUIRED`。

## 13. API 请求

审计 Client 已覆盖：

- `GET /football/fixtures/date/{date}?include=participants;league`
- `GET /football/odds/premium/fixtures/{fixtureId}?include=bookmaker;market;history`
- `GET /football/odds/inplay/fixtures/{fixtureId}?include=bookmaker;market`
- `GET /football/odds/premium/updated/between/{from}/{to}`，代码限制区间不超过 300 秒

所有分页逐页计数，最多 50 条/页。无 Token 分支在任何调用之前返回；本轮实测请求数为 `0`。

## 14. 日请求量估算

按每场从开赛前 24 小时开始，采用指定的阶梯频率：

- 24h–6h：18 次
- 6h–2h：8 次
- 2h–30m：9 次
- 30m–开赛：6 次
- 合计：约 41 次/场

对当前 130 场唯一官方比赛，逐 fixture 拉取约 `130 × 41 = 5,330` 请求/日。5 家 bookmaker × 3 个 market 是返回记录过滤维度，不应再乘入 HTTP 请求数。

若采用 Premium 全局 updated-between：每 5 分钟约 288 次/日；若按供应商近实时建议每 5 秒则 17,280 次/日（720 次/小时），另加赛事发现、分页和对账请求。实际分页量与当前套餐限额为 `NOT_TESTED_TOKEN_REQUIRED`。官方当前说明额度按 entity/小时计算，Starter/Pro/Growth/Enterprise 分别为 2,000/2,500/3,000/5,000，每一页计一次请求。[Rate Limit](https://docs.sportmonks.com/v3/api/rate-limit)。

## 15. Odds V2 映射

| Sportmonks | Odds V2 |
|---|---|
| `fixture_id` | `fixtureId`，经只读 ProviderFixtureMappingPreview 关联 `matchId` |
| `bookmaker_id` + `bookmaker.name` | `OddsBookmakerDto` |
| Premium Pre-match | `sourceType=BOOKMAKER`, `phase=PRE_MATCH` |
| Inplay bookmaker odds | `sourceType=BOOKMAKER`, `phase=LIVE` |
| `market_id` + market name | `providerMarketId/name` + canonical `marketKey` |
| `handicap` / `total` | `lineRaw`, `lineValue`, `lineKey` |
| `label/name` + `value` | `OddsSelectionV2Dto` |
| `stopped` | `suspended` |
| `latest_bookmaker_update` | `sourceUpdatedAt` |
| 审计抓取时刻 | `capturedAt` |

未知市场不猜测语义，保留为 `SPORTMONKS_MARKET_{marketId}`。本轮没有修改冻结合同，也没有写库。

## 16. 缺失字段

- 公开 Premium payload 未显示稳定的 `main` 主盘标识，映射为 `null`。
- 没有已验证的独立 opening/closing 布尔标识。
- 历史记录是否携带足以还原每次盘口 line 的完整上下文尚未实测。
- Live 的 `latest_bookmaker_update` 示例可能为 null，真实空值率未知。
- selection handicap 符号与参与方方向需真实 payload 验证。

以上均禁止用假数据补齐。

## 17. 限制与风险

- Premium 是可选/付费能力，当前套餐未知，403 风险未验证。
- 足球联赛、赛事、bookmaker 和 market 覆盖以订阅和当时供应为准。
- Premium 历史仅保留到开赛后约 7 天，不适合作为长期历史库的唯一回溯来源。
- 分页会消耗请求额度；全量赔率容易产生大量页。
- 供应商文档能力不等于中国官方赛事样本覆盖。
- 没有 Token，无法评价 SLA、稳定性、数据延迟、错误率或成本。

## 18. Sportradar 对比

| 维度 | Sportmonks | Sportradar Odds Comparison |
|---|---|---|
| 本项目账号实测 | TOKEN_REQUIRED | NOT_TESTED / 无本轮账号测试 |
| 全球 bookmaker | Premium 文档称扩大 bookmaker 覆盖，当前套餐未知 | OC Core 官方称 140+ global bookmakers |
| Prematch / Live | 均有 REST 端点 | Prematch、Live、Futures、Props，具体权限按 API key 配置 |
| 增量 | Premium updated-between，最大 5 分钟窗口 | Change log / polling 体系，产品层级更复杂 |
| 历史 | Premium 约到开赛后 7 天 | Odds Comparison 文档说明赔率通常在完赛后 24h 移除，具体 feed 有差异 |
| 接入复杂度 | 相对直接，fixture/market/bookmaker 模型清晰 | 产品线、地区包和 Mapping API 更复杂，企业开通色彩更强 |

Sportradar 依据：[Odds API Overview](https://developer.sportradar.com/odds/reference/intro)、[OC Core Release](https://developer.sportradar.com/sportradar-updates/changelog/odds-comparison-core-release)、[OC Prematch Overview](https://developer.sportradar.com/odds/reference/oc-prematch-overview)、[Live Odds API](https://developer.sportradar.com/sportradar-updates/changelog/odds-comparison-live-odds-api)。这不是对 Sportradar 的账号级验收。

## 19. 是否推荐正式接入

当前结论：`TOKEN_REQUIRED`，暂不批准正式接入。

原因不是已经判定 Sportmonks 不合格，而是最关键的 20 场 fixture 覆盖、bookmaker 覆盖、1X2/让球/大小球完整性、opening/history、LIVE 权限、更新时间质量和实际额度都没有账号级证据。获得一个已有权限的测试 Token 后，应直接运行同一审计入口；禁止为了测试而自动购买或升级。

通过门槛建议：fixture 命中率、三大市场覆盖率、指定 bookmaker 覆盖率、更新时间空值率/P95 延迟、历史连续性和请求预算全部达到产品约束后，再单独审批正式 Provider。

## 20. 是否建议迁移

不建议迁移，当前明确禁止迁移。

- Prisma：未修改，无 migration。
- Odds V2：未写入。
- Cron：未增加。
- UI：未修改。
- Legacy odds：未删除或替换。
- Sporttery / API-Football Provider：未修改。

本轮新增的是可删除、无状态、只读的审计 Client、Adapter、Preview Service、管理端 audit 路由和命令行验证脚本。最终结论保持：`TOKEN_REQUIRED`。

## 附：验证命令与结果

```text
npm run test:sportmonks-audit -- 2026-08-08
status=TOKEN_REQUIRED
requestCount=0
writeDatabase=false
sample=20
mappingStatus=NOT_TESTED_TOKEN_REQUIRED (20/20)
```

```text
npm run build
NestJS build: PASS
Next.js build / TypeScript: PASS
```

只读 HTTP 入口：`POST /admin/odds-v2/sportmonks/audit`，body 为 `{ "businessDate": "2026-08-08" }`。
