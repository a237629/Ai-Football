# 赛事中心真实数据出口收口报告

业务日期：`2026-08-08`

## 1. 三个接口的数据来源

以下三个接口的比赛清单均以 `OfficialMarketEntry` 为唯一入口：

- `GET /matches/today?date=YYYY-MM-DD`：竞彩与北单官方记录的唯一赛事并集。
- `GET /matches/jingcai?date=YYYY-MM-DD`：仅 `marketType=JINGCAI` 的官方记录。
- `GET /matches/beidan?date=YYYY-MM-DD`：仅 `marketType=BEIDAN` 的官方记录。

服务先查询指定 `businessDate` 的 `OfficialMarketEntry`，再批量查询已有 `matchId` 对应的 `Match`。`Match` 只补充实时状态、比分、Logo、赔率、统计和 AI 分析，不能决定一场赛事是否属于竞彩或北单。三个列表接口不再从 API-Football 的全部 `Match` 反推市场身份。

同一 `matchId` 的竞彩、北单记录合并成一项；无 `matchId` 的记录使用官方开赛时间与官方主客队构造稳定身份键，因此不会因缺少 API 数据而被过滤。

## 2. OfficialMarketEntry DTO 结构

后端统一返回 `OfficialMatchListItemDto`：

```ts
{
  displayId,
  businessDate,
  officialEntryIds,
  matchId,
  fixtureId,
  league: { id, nameZh },
  homeTeam: { id, nameZh, logo },
  awayTeam: { id, nameZh, logo },
  kickoffTimeBeijing,
  kickoffTimeUtc,
  status,
  minute,
  score,
  markets: { jingcai, beidan },
  officialNumbers: { jingcai?, beidan? },
  matched,
  matchConfidence,
  dataAvailability: { live, odds, ai },
  ai,
  handicap,
  odds
}
```

前端不再自行拼接 `OfficialMarketEntry`、`Match`、`Team` 和 `DataSource`。

## 3. 竞彩数量

业务日官方快照：

- snapshotTotal：25
- scheduled：20
- live：5
- finished：0
- active：25
- currentOfficialFeedCount：20

当前官方销售接口只返回20场不能缩减已确认的25场业务日快照，差额赛事仍保留在 `OfficialMarketEntry`。

## 4. 北单数量

业务日官方快照：

- snapshotTotal：129
- scheduled：101（包括4场 `MATCHING`，作为今日活动官方赛事保留）
- live：25
- finished：3
- active：126
- currentOfficialFeedCount：129

今日北单接口返回126场；3场已结束赛事由历史接口返回。

## 5. 重叠数量

当前业务日竞彩与北单重叠24场。重叠依据两个 `OfficialMarketEntry` 指向同一 `matchId`，不根据联赛、国家或球队名称推断。

## 6. 全部唯一赛事数量

- 竞彩快照：25
- 北单快照：129
- 重叠：24
- unionSnapshotTotal：`25 + 129 - 24 = 130`
- unionActiveTotal：127

页面 Tab 显示活动赛事数量，因此全部赛事显示127，而不是154或130。业务日完整快照数量仍为130，不因停售、开赛或完赛而丢失。

## 7. matched / unmatched 数量

按官方记录统计的固定快照仍为：

- MATCHED：150 / 154
- UNMATCHED：4 / 154

按唯一比赛卡片统计：

- 快照唯一 MATCHED：126
- 快照唯一 UNMATCHED：4
- 今日活动并集 MATCHED：123
- 今日活动并集 UNMATCHED：4

差异来自24场竞彩/北单重叠和3场已经结束的北单比赛。

## 8. 业务日快照与实时状态

`OfficialMarketEntry` 的同步仍是 upsert：只新增或更新，不存在“本次官方销售接口未返回就删除历史官方记录”的逻辑。

- 官方市场源负责赛事身份与业务日资格。
- `OfficialMarketEntry` 保存业务日官方赛事快照。
- `Match.status` 决定赛事进入今日还是历史区域。
- 今日接口仅返回 `SCHEDULED`、`LIVE` 和仍在匹配的官方赛事。
- `FINISHED` 不在今日接口展示，由 `/matches/history` 返回。

验收时 `/matches/history?date=2026-08-08` 返回3场，与今日并集130减去活动并集127一致，没有发生完赛后数据丢失。

## 9. 4场 unmatched 的展示

以下4场在 `/matches/today` 和 `/matches/beidan` 中均存在，在 `/matches/jingcai` 中不存在：

| 北单编号 | 联赛 | 主队 | 客队 | DTO状态 |
| --- | --- | --- | --- | --- |
| 26083-0177-B51171 | 巴西甲 | 科里蒂巴 | 沙佩科恩斯 | MATCHING |
| 26083-0178-B51165 | 巴西甲 | 博塔弗戈 | 弗鲁米嫩塞 | MATCHING |
| 26083-0179-B110533 | 阿职联 | 科尔多瓦学院 | 门多萨体操 | MATCHING |
| 26083-0180-B110535 | 阿职联 | 阿根廷独立 | 普拉腾斯 | MATCHING |

四场的 `score`、`ai`、`odds` 均为 `null`。UI 显示“数据匹配中”、AI评分 `--`、盘口 `--`、即时赔率 `--`，比赛分析入口禁用；未匹配记录不显示收藏按钮，避免把 `OfficialMarketEntry.id` 错传给只接受 `matchId` 的收藏接口。

## 10. 中文球队显示验证

列表 DTO 优先使用官方记录中的中文联赛、中文主队和中文客队名称，已匹配赛事仅从 API-Football Match 获取 Logo 与补充数据。

对业务日127条活动赛事检查以下禁止英文名称：

- `Manchester City`
- `Inter Miami CF`
- `QPR`
- `Cerezo Osaka`

命中数量：0。

## 11. 动态赛事分类验证

赛事分类完全从当前接口响应的 `league.nameZh` 去重生成，没有静态联赛 Tab。当前全部赛事响应动态生成39个联赛分类；切换竞彩或北单后会基于新接口结果重新生成。

## 12. Network 三个接口调用验证

使用无头 Chrome，通过 Chrome DevTools Protocol 实际打开今日赛事页面并依次点击三个 Tab。浏览器采集结果：

| Tab | 浏览器请求 | HTTP | 接口返回数 | UI最终卡片数 |
| --- | --- | ---: | ---: | ---: |
| 全部赛事 | `/matches/today` | 200 | 127 | 127 |
| 竞彩 | `/matches/jingcai` | 200 | 25 | 25 |
| 北单 | `/matches/beidan` | 200 | 126 | 126 |

验收脚本：`scripts/verify-official-match-ui-network.mjs`。

切换时立即进入 loading 状态，旧列表降低 opacity，同时覆盖卡片 skeleton；按钮保持固定最小宽度，接口返回后平滑替换。

## 13. AI策略机会来源验证

AI策略机会只从当前官方接口响应中选择，并同时要求：

- `matched === true`
- `dataAvailability.ai === true`
- `aiScore !== null`

当前业务日符合条件数量为0，页面显示“暂无符合条件的AI机会”，没有随机选择 API-Football 比赛，也不会把未分析赛事显示为 AI 0 分。

## 14. 修改文件

后端：

- `backend/src/modules/match/dto/official-match-list-item.dto.ts`
- `backend/src/modules/match/official-match-list.service.ts`
- `backend/src/modules/match/match.controller.ts`
- `backend/src/modules/match/match.module.ts`

前端：

- `frontend/src/services/official-matches.ts`
- `frontend/src/components/match/types.ts`
- `frontend/src/components/match/TodayMatches.tsx`
- `frontend/src/components/match/MatchCard.tsx`
- `frontend/src/components/match/HistoryMatches.tsx`
- `frontend/src/app/(system)/matches/history/page.tsx`

验收与文档：

- `scripts/verify-official-match-ui-network.mjs`
- `docs/official-match-list-ui-integration-report.md`

本阶段未修改 Team Identity、Matcher 2.0、TeamAlias、League Identity、API-Football 双自然日同步、赔率同步、实时状态同步增强或 AI 分析生成逻辑。

## 15. NestJS build

`npm run build --workspace backend`：通过。

根工作区 `npm run build` 中 NestJS 再次构建：通过。

## 16. Next.js build 与 TypeScript

`npm run build --workspace frontend`：通过。

- Next.js production compile：通过
- TypeScript：通过
- 27个页面静态/动态生成：通过

额外执行：

- `npx tsc --noEmit -p backend/tsconfig.json`：通过
- `npx tsc --noEmit -p frontend/tsconfig.json`：通过

## 结论

赛事中心的真实比赛清单已经收口到 `OfficialMarketEntry`。API-Football Match 不再决定竞彩/北单身份；未匹配官方比赛可见，重叠赛事只显示一张卡片，活动数量与业务日快照数量已经明确分离，结束赛事可以从历史赛事访问。
