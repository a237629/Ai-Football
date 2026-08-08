# 业务日双自然日同步修复报告

> 执行日期：2026-08-08（Asia/Shanghai）  
> 业务日：2026-08-08  
> 修改范围：仅 API-Football 指定业务日比赛同步、公共业务窗口计算、管理接口返回及验收脚本。未修改 Matcher、翻译数据、Prisma 模型、前端或官方竞彩/北单 Provider。

## 1. 修复结论

指定日期管理同步已经从“单自然日请求 + 00:00～24:00 过滤”改为“双自然日请求 + 中国彩票业务窗口过滤”。

```text
修改前 requestedDates: ["2026-08-08"]
修改后 requestedDates: ["2026-08-08", "2026-08-09"]

业务窗口（北京时间）: [2026-08-08 10:00:00, 2026-08-09 10:00:00)
业务窗口（UTC）:      [2026-08-08T02:00:00.000Z, 2026-08-09T02:00:00.000Z)
```

窗口使用显式 UTC 运算表达 `Asia/Shanghai` 的 UTC+8，不依赖服务器本地时区。

## 2. API 请求与过滤结果

本次两个请求均成功完成，无缺失日期：

| 指标 | 结果 |
|---|---:|
| requestedDatesCompleted | 2026-08-08、2026-08-09 |
| requestedDatesMissing | 空 |
| 08-08 API 返回 | 1117 |
| 08-09 API 返回 | 744 |
| 按 fixture id 合并去重 | 1861 |
| 业务窗口过滤后 | 1224 |
| 最终数据库窗口 Match | 1224 |

最终幂等复跑结果为 `createdCount=0`、`updatedCount=1224`。第一次新逻辑同步产生 `createdCount=362`、`updatedCount=862`；再次执行没有创建重复 Match。

## 3. 数据库分段验收

统计限定 `DataSource.providerName = API Football`：

| 北京时间范围 | 数量 |
|---|---:|
| A：2026-08-08 10:00～2026-08-09 00:00 | 860 |
| B：2026-08-09 00:00～2026-08-09 10:00 | **364** |
| 完整业务窗口 | **1224** |

核心验收通过：B 已从修复前的 0 增至 364。

## 4. 原 Matcher 重跑结果

Matcher 代码及 TeamTranslation、LeagueTranslation 均未修改。为保证与修复前基线一致，使用数据库保留的完整 25 场竞彩和 129 场北单重新执行原 Matcher。

| 市场 | 修复前 | 修复后 | 未匹配 |
|---|---:|---:|---:|
| 竞彩足球 | 0 / 25 | **0 / 25** | 25 |
| 北京单场 | 1 / 129 | **3 / 129** | 126 |
| 合计 | 1 / 154 | **3 / 154** | 151 |

补充说明：验收时官方竞彩实时接口返回的当期在售列表已由早先的25场变化为20场，但数据库未删除原业务日记录。本次基线重跑明确使用数据库中的原始25场，避免样本变化污染前后对比。

## 5. 修复后诊断统计

诊断候选口径为同一 API-Football Provider、官方开赛 Instant ±10 分钟；候选存在不代表球队 identity 已确认，也不会自动绑定。

| 指标 | 数量 |
|---|---:|
| 官方总赛事 | 154 |
| 存在 ±10 分钟时间候选 | **154** |
| 无时间候选 | **0** |
| 主客队 identity 同时识别 | **15** |
| 原 Matcher 成功 | **3** |
| 次日凌晨官方赛事 | 53 |
| 53场中现已找到时间候选 | **53** |

时间窗口缺口已被完整消除。Matcher 只增加2场成功，说明剩余151场主要仍受球队 identity、联赛强条件等第二阶段问题影响；本轮没有顺手修复这些问题，也没有降低准确率强行绑定。

## 6. API 额度保护

- 两个日期按顺序请求，并记录 `requestedDatesCompleted` 与 `requestedDatesMissing`。
- 若第一天成功、第二天触发额度限制，第一天已取得的数据仍会按业务窗口 upsert，不清空或删除历史数据。
- 因 Prisma `SyncStatus` 当前没有 `PARTIAL` 且本轮禁止修改 Prisma，额度中断使用已有的 `LIMIT_REACHED` 状态，绝不记录为完整 `SUCCESS`。
- 日志同时记录业务日期、双请求日期、北京时间/UTC边界、两日返回量、合并去重量、业务窗口量、新建量和更新量。

本次实际双请求均成功，未触发额度中断分支。

## 7. 修改文件

1. `backend/src/common/time/jingcai-day.ts`
   - 新增 `getChinaLotteryBusinessWindow()`，返回业务日、北京时间边界、UTC Instant 和两个请求日期。
2. `backend/src/modules/match-time/match-time.service.ts`
   - 暴露公共业务窗口函数。
3. `backend/src/modules/data-provider/services/sync-match.service.ts`
   - exactDate 与定时同步统一抓取两个自然日；按 fixture id 去重；按业务窗口过滤；增加完整性日志、部分完成/额度保护；保持 DataSource upsert 幂等，并刷新已有 Match 时间和状态。
4. `backend/src/modules/admin-sync/admin-sync.service.ts`
   - 管理接口按业务窗口统计，并返回完整同步信息。
5. `backend/scripts/verify-business-day-sync.ts`
   - 使用原 Matcher 重跑154场并输出只读验收统计。
6. `docs/business-day-dual-date-sync-fix-report.md`
   - 本报告。

## 8. Build 结果

执行：

```text
npm run build
```

结果：成功（exit code 0）。

- Next.js 生产构建成功，TypeScript 通过，27个页面生成完成。
- NestJS 生产构建成功。

## 9. 停止点

第一阶段业务日双自然日同步修复已完成。未继续修改 Matcher、球队翻译、联赛翻译、Prisma、前端或官方数据源，等待下一阶段确认。
