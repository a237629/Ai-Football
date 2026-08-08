# 实时比赛状态同步 V2 验收报告

业务日期：`2026-08-08`

## 1. 实时同步架构

数据流已经统一为：

```text
当前业务日 OfficialMarketEntry（仅赛事身份）
  → 去重后的 matched Match
  → 分级同步候选
  → API-Football live=all 批量状态
  → 必要时按自然日低频终态对账
  → Match 实时字段与 dataFreshness
  → Official Match DTO 过期保护
  → Today / History / Match Detail UI
```

实时任务不再查询业务窗口内全部 API Match，也不再逐场调用 `/fixtures?id=...`。候选必须来自当前业务日 `OfficialMarketEntry`，且 `matchStatus=MATCHED`、`matchId` 存在。

`OfficialMarketEntry` 没有被修改或删除；赛事身份与实时状态职责保持分离。

## 2. 状态映射

统一增加 `MatchStatusMapper`，前端不理解 API-Football 原始状态码。

| API状态 | 内部状态 | 终态 |
| --- | --- | --- |
| TBD、NS | SCHEDULED | 否 |
| 1H、HT、2H、ET、BT、P、SUSP、INT、LIVE | LIVE | 否 |
| FT、AET、PEN、AWD、WO | FINISHED | 是 |
| PST | POSTPONED | 是 |
| CANC、ABD | CANCELLED | 是 |

原始状态仍保存在 `Match.statusDetail`，用于半场等细分展示。

## 3. 同步频率策略

- 距离开赛超过2小时：每30分钟进入一次候选。
- 距离开赛不超过2小时：每5分钟进入一次候选。
- LIVE：正常额度下每60秒进入一次候选。
- 额度低于安全阈值：只同步 LIVE，LIVE 间隔降为5分钟。
- FINISHED、CANCELLED、POSTPONED：停止实时轮询。
- 同一时刻只允许一个实时任务运行，避免任务重叠。

调度器仍每分钟检查一次，但“检查”不等于发起API请求；只有满足对应间隔的候选才会请求。

## 4. API 调用优化

API-Football 免费计划在验收中明确返回：`Free plans do not have access to the Ids parameter.`，因此不能使用 `fixtures?ids=...`。

最终免费计划方案：

1. 每轮用一次 `GET /fixtures?live=all` 获取批量实时状态。
2. 只保留当前业务日官方赛事关联 fixture。
3. 对数据库仍为 LIVE、但已不在 live 结果中的赛事，按其北京时间自然日进行低频对账，从而识别 FT。
4. 同一自然日只请求一次，不逐场请求。

第一次25场旧 LIVE 手动同步实际使用2次请求：一次 `live=all`，一次自然日对账。没有发生25次逐场请求。

## 5. 数据新鲜度规则

Match 新增并维护：

- `lastLiveSyncAt`
- `dataFreshness`: LIVE / STALE / CACHE / UNKNOWN
- 半场、加时、点球阶段比分字段

规则：

- 成功同步且不超过2分钟：LIVE。
- LIVE 超过2分钟未成功更新：STALE。
- API失败、缺少返回或额度耗尽：CACHE，并保留最后比分和状态。
- 从未取得实时状态：UNKNOWN。
- LIVE 超过10分钟不再显示旧分钟；DTO 显示“数据延迟”。
- 超过30分钟显示“状态待更新”。
- CACHE 显示“缓存数据”或“数据更新暂停”，不会清空比赛。

## 6. 当前 SCHEDULED 数量

最终调试接口：`scheduledMatches = 94`。

其中包含4场仍未关联 Match 的官方赛事；它们继续显示“数据匹配中”，不参与实时 API 同步。

## 7. 当前 LIVE 数量

最终调试接口：`liveMatches = 8`。

今日接口中 `statusDisplay=LIVE` 的卡片也是8张；所有8场均有最近两分钟内的 `lastLiveSyncAt`，不会显示历史遗留分钟。

## 8. 当前 STALE 数量

最终运行态：`staleMatches = 0`。

人工过期测试期间曾构造1场 STALE，DTO 正确抑制分钟后已恢复原始数据。

## 9. 当前 CACHE 数量

最终运行态：`cachedMatches = 0`。

免费计划拒绝 ids 的首次探测失败时，数据库最后状态被保留并临时标记 CACHE；切换 `live=all` 后同步成功，相关比赛恢复 LIVE/终态新鲜度。

## 10. 手动同步测试

### 全部当前 LIVE

`POST /admin/sync/live`

```json
{
  "status": "SUCCESS",
  "candidateMatches": 123,
  "requestedMatches": 25,
  "updatedMatches": 25,
  "finishedMatches": 25,
  "failedMatches": 0,
  "requestCount": 2,
  "apiRemaining": 91
}
```

### 单场

`POST /admin/sync/live/746`

```json
{
  "status": "SUCCESS",
  "requestedMatches": 1,
  "updatedMatches": 1,
  "requestCount": 1,
  "apiRemaining": 90
}
```

## 11. LIVE → FINISHED 测试

同步前：

- 数据库 LIVE：25
- 历史赛事：3

API 自然日对账返回这25场均为 `FT`。同步后：

- `updatedMatches = 25`
- `finishedMatches = 25`
- 25场 Match 全部由 LIVE 更新为 FINISHED
- 历史赛事由3场增加到28场
- OfficialMarketEntry 快照仍为130场唯一赛事，没有删除

随后另有8场比赛真实开赛并由定时同步从 SCHEDULED 更新为 LIVE，证明开始与结束两个方向均可自动转换。

## 12. 五场 API / 数据库 / 前端一致性

验证脚本用一次自然日请求复核最近完场的5场：

| matchId | fixtureId | API | 数据库 | 前端历史DTO | 一致 |
| ---: | ---: | --- | --- | --- | --- |
| 706 | 1576137 | FT | FINISHED / FT | FINISHED | 是 |
| 683 | 1507027 | FT | FINISHED / FT | FINISHED | 是 |
| 705 | 1576136 | FT | FINISHED / FT | FINISHED | 是 |
| 684 | 1510409 | FT | FINISHED / FT | FINISHED | 是 |
| 680 | 1507023 | FT | FINISHED / FT | FINISHED | 是 |

五场均不再出现在 `/matches/today`，均可在 `/matches/history` 找到。

## 13. 过期 LIVE 保护测试

人工构造：

```text
matchId = 520
status = LIVE
minute = 37
lastLiveSyncAt = 20分钟前
dataFreshness = STALE
```

Official Match DTO 实际返回：

```json
{
  "status": "LIVE",
  "statusDisplay": "DATA_DELAYED",
  "minute": null,
  "dataFreshness": "STALE",
  "dataAvailability": { "live": false }
}
```

测试通过，原始数据库字段已在 `finally` 中完整恢复。前端依据 `statusDisplay` 显示黄色“⚠ 数据延迟”，不会显示绿色 `LIVE 37'`。

## 14. API 额度消耗与保护

- 主手动同步：2次请求，响应头剩余91。
- 初次分级调度刷新98场候选：3次批量请求，不是98次逐场请求。
- 五场一致性复核：1次自然日请求。
- 单场手动刷新：1次 `live=all` 请求。
- 最终实时日志显示 `apiRemaining = 86`。

每条 LIVE SyncLog 记录：candidateMatches、requestedMatches、updatedMatches、finishedMatches、failedMatches、requestCount、duration、apiRemaining、resultStatus。

检测到当日 LIMIT_REACHED 后，后续实时任务直接停止外部请求，将活动 LIVE 标记为 CACHE，并返回“数据更新暂停”。低于安全阈值时只保留低频 LIVE 同步。

## 15. 调试接口

新增 `GET /data-center/live-status`，最终返回摘要：

```json
{
  "businessDate": "2026-08-08",
  "activeOfficialMatches": 102,
  "matchedActiveMatches": 98,
  "scheduledMatches": 94,
  "liveMatches": 8,
  "staleMatches": 0,
  "cachedMatches": 0,
  "apiRemaining": 86
}
```

接口同时返回每场 LIVE 的 matchId、fixtureId、status、minute、lastLiveSyncAt 和 freshness。

## 16. 前端轮询与展示

- 今日赛事存在 LIVE：每60秒静默刷新当前 Tab 对应接口。
- 没有 LIVE：每5分钟静默刷新。
- 比赛详情 LIVE：每60秒刷新。
- 没有每秒轮询，也没有整页闪白。
- LIVE 使用绿色；未开始使用蓝灰；延迟和缓存使用黄色；长时间待更新使用红色。
- DTO 对 STALE/CACHE/UNKNOWN 主动清空 minute，前端无法误显示过期分钟。

## 17. 修改文件

数据库：

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260808220000_live_match_sync_v2/migration.sql`

后端实时同步：

- `backend/src/modules/data-provider/status/match-status.mapper.ts`
- `backend/src/modules/data-provider/dto/match.dto.ts`
- `backend/src/modules/data-provider/adapters/api-football.adapter.ts`
- `backend/src/modules/data-provider/providers/football-provider.interface.ts`
- `backend/src/modules/data-provider/providers/api-football.provider.ts`
- `backend/src/modules/data-provider/services/sync-live-match.service.ts`
- `backend/src/modules/admin-sync/admin-sync.service.ts`
- `backend/src/modules/admin-sync/admin-sync.controller.ts`
- `backend/src/modules/data-center/data-center.service.ts`
- `backend/src/modules/data-center/data-center.controller.ts`
- `backend/src/modules/data-center/data-center.module.ts`
- `backend/src/modules/match/dto/official-match-list-item.dto.ts`
- `backend/src/modules/match/official-match-list.service.ts`
- `backend/src/modules/match/match.service.ts`

前端：

- `frontend/src/services/official-matches.ts`
- `frontend/src/services/matches.ts`
- `frontend/src/components/match/types.ts`
- `frontend/src/components/match/MatchCard.tsx`
- `frontend/src/components/match/TodayMatches.tsx`
- `frontend/src/components/match-detail/types.ts`
- `frontend/src/components/match-detail/MatchHeader.tsx`
- `frontend/src/components/match-detail/MatchDetailPage.tsx`

验收：

- `backend/scripts/verify-live-sync-v2.ts`
- `backend/scripts/verify-stale-live-protection.ts`
- `docs/live-match-sync-v2-report.md`

未修改 OfficialMarketEntry 模型、Team Identity、Matcher 2.0、竞彩 Provider、北单 Provider、赔率同步或 AI 策略生成。

## 18. Build

- Prisma migration deploy：通过
- Prisma Client generate：通过
- NestJS build：通过
- Next.js production build：通过
- Next.js TypeScript：通过
- Backend `tsc --noEmit`：通过
- Frontend `tsc --noEmit`：通过

## 结论

实时状态同步已从“每分钟逐场请求且没有新鲜度”升级为“官方赛事候选、分级调度、批量 live 查询、低频终态对账、额度降级和前端过期保护”。真实验收中25场遗留 LIVE 已自动进入 FINISHED/历史赛事，当前8场 LIVE 都具有可信的新鲜度。
