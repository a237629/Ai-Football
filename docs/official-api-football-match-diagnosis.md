# 官方赛事与 API-Football 匹配诊断报告

> 诊断时间：2026-08-08（Asia/Shanghai）  
> 范围：只读检查同步代码、Match/DataSource、OfficialMarketEntry 及翻译表；未修改业务代码、Prisma 或数据。

## 1. 结论摘要

当前 `0/25` 与 `1/129` 不是单一原因，而是两个问题叠加：

1. **指定日期补同步只抓自然日**：`exactDate=true` 时只请求 `2026-08-08`，不请求 `2026-08-09`。数据库业务窗口后半段（00:00–10:00）为 **0 场**。
2. **当前 Matcher 要求主队、客队、联赛三者别名同时命中**：大量中英文队名没有形成同一 identity，联赛中英文别名不全也会直接否决。

关键数字：

| 指标 | 数量 |
|---|---:|
| 官方赛事 | 154 |
| 8月8日10:00–24:00 数据库 API Match | 828 |
| 8月9日00:00–10:00 数据库 API Match | **0** |
| 官方赛事中位于凌晨后半段 | **53** |
| 在已有数据中存在 ±10 分钟时间对齐候选 | 98 |
| 至少一支队 identity 可识别 | 38 |
| 主客队 identity 都可识别 | 9 |
| 当前严格 Matcher 成功 | 1 |

## 2. 当前 API-Football 实际同步范围

Provider 请求形式：

```http
GET /fixtures?date=YYYY-MM-DD&timezone=Asia/Shanghai
```

| 参数 | 当前值 |
|---|---|
| `date` | 由 `getTodayMatches(date)` 传入 |
| `from` | 未使用 |
| `to` | 未使用 |
| `timezone` | `Asia/Shanghai` |

定时正式同步（`exactDate=false`）的设计本身是正确的：

```text
date=2026-08-08 + date=2026-08-09
→ 合并去重
→ 按 UTC Instant 过滤 [2026-08-08T02:00Z, 2026-08-09T02:00Z)
```

但本次之前执行的指定日期补同步走 `AdminSyncService -> syncMatches(date, { exactDate: true })`，实际为：

```text
date=2026-08-08
from=无
to=无
timezone=Asia/Shanghai
请求次数=1
过滤范围=2026-08-08 00:00–24:00 北京时间
```

最近成功 SyncLog 也证实：

```json
{
  "requestedDates": ["2026-08-08"],
  "currentDayApiCount": 1086,
  "nextDayApiCount": 0,
  "uniqueTimeFiltered": 1086
}
```

## 3. 正确竞彩业务窗口

```text
北京时间：2026-08-08 10:00:00 至 2026-08-09 10:00:00
UTC Instant：2026-08-08T02:00:00Z 至 2026-08-09T02:00:00Z
```

数据库 Match + DataSource（`providerName=API Football`）实测：

| 北京时间分段 | 数量 |
|---|---:|
| 08-08 10:00 – 08-09 00:00 | 828 |
| 08-09 00:00 – 08-09 10:00 | **0** |
| 完整业务窗口 | 828 |

官方154场中有53场在08-09 00:00–10:00，这些赛事无法被当前数据库匹配。

## 4. 20场未匹配样本及诊断候选

诊断搜索使用官方时间 ±12 小时，不套用当前 Matcher。由于每场在 ±12 小时内可有数百条无关比赛，下表列出时间/赛事/已有别名得分最高的候选；“无高信号候选”不代表 ±12 小时内没有其他无关 Match。

### 竞彩10场

| 编号 | 官方赛事 | 官方对阵 / 北京时间 | 最高信号 API 候选 | 诊断 |
|---|---|---|---|---|
| 周六001 | 日本职业联赛 | 大阪樱花 vs 冈山绿雉 / 18:00 | `1554001` J1 League, Cerezo Osaka vs Fagiano Okayama, 18:00 | AWAY_TEAM_NAME_MISMATCH |
| 周六003 | 韩国职业联赛 | 安养FC vs 大田市民 / 19:00 | `1507022` K League 1, FC Anyang vs Daejeon Citizen, 19:00 | HOME_TEAM_NAME_MISMATCH |
| 周六006 | 挪威超级联赛 | 瓦勒伦加 vs 博德闪耀 / 20:00 | 同时间有 API Match，但两支队别名均未连通 | HOME_TEAM_NAME_MISMATCH |
| 周六009 | 英格兰联赛杯 | 西汉姆联 vs 朴次茅斯 / 22:00 | `1567418` League Cup, West Ham vs Portsmouth, 22:00 | AWAY_TEAM_NAME_MISMATCH |
| 周六011 | 挪威超级联赛 | 维京 vs 萨尔普斯堡 / 22:00 | 同时间有 API Match，对应队名 identity 不完整 | HOME_TEAM_NAME_MISMATCH |
| 周六014 | 瑞典超级联赛 | 米亚尔比 vs 埃尔夫斯堡 / 23:30 | `1494237` Allsvenskan, Mjallby AIF vs IF Elfsborg, 23:30 | HOME_TEAM_NAME_MISMATCH |
| 周六017 | 葡萄牙超级联赛 | 吉马良斯 vs 阿罗卡 / 08-09 01:00 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |
| 周六019 | 法国乙级联赛 | 波城FC vs 阿纳西 / 02:45 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |
| 周六022 | 荷兰甲级联赛 | 阿尔克马尔 vs 海牙 / 03:00 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |
| 周六025 | 巴西甲级联赛 | 博塔弗戈 vs 弗鲁米嫩塞 / 08:00 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |

### 北单10场

| 编号 | 官方赛事 | 官方对阵 / 北京时间 | 最高信号 API 候选 | 诊断 |
|---|---|---|---|---|
| 26083-0052-B100173 | J2联赛 | 北海道札幌冈萨多 vs 德岛漩涡 / 13:40 | `1606596` J2 League, Consadole Sapporo vs Tokushima Vortis, 13:45 | HOME_TEAM_NAME_MISMATCH |
| 26083-0066-B100180 | J2联赛 | 鸟栖砂岩 vs 甲府风林 / 18:25 | `1606603` J2 League, Sagan Tosu vs Ventforet Kofu, 18:30 | LEAGUE_NAME_MISMATCH |
| 26083-0080-B102761 | 英联杯 | 剑桥联 vs 巴尼特 / 19:55 | `1567395` League Cup, Cambridge United vs Barnet, 20:00 | HOME_TEAM_NAME_MISMATCH |
| 26083-0095-B102750 | 英联杯 | 伯顿 vs 布莱克本 / 21:55 | `1567394` League Cup, Burton Albion vs Blackburn, 22:00 | HOME_TEAM_NAME_MISMATCH |
| 26083-0109-B102767 | 英联杯 | 斯旺西 vs 伯明翰 / 21:55 | `1567417` League Cup, Swansea vs Birmingham, 22:00 | AWAY_TEAM_NAME_MISMATCH |
| 26083-0123-B99144 | 荷乙 | 邓伯什 vs 阿尔梅勒城 / 22:25 | 无高信号同队候选 | NO_API_FIXTURE |
| 26083-0137-B51565 | 挪超 | 斯达 vs 腓特烈斯塔 / 23:55 | 无高信号同队候选 | NO_API_FIXTURE |
| 26083-0151-B99554 | 波兰甲 | 凯尔采科罗纳 vs 华沙莱吉亚 / 02:10 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |
| 26083-0165-B101594 | 比甲 | 圣特赖登 vs 洛默尔 / 02:40 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |
| 26083-0180-B110535 | 阿职联 | 阿根廷独立 vs 普拉腾斯 / 06:00 | 数据库00:00后无 API Match | TIME_WINDOW_MISSING |

20场样本主因计数：

| 原因 | 数量 |
|---|---:|
| TIME_WINDOW_MISSING | 7 |
| HOME_TEAM_NAME_MISMATCH | 7 |
| AWAY_TEAM_NAME_MISMATCH | 3 |
| LEAGUE_NAME_MISMATCH | 1 |
| NO_API_FIXTURE | 2 |
| HOME_AWAY_REVERSED / KICKOFF_TIME_MISMATCH / MULTIPLE_CANDIDATES | 0 |

## 5. 全154场的机器诊断分布

使用现有 TeamTranslation/FootballTranslation/LeagueTranslation identity 图、时间 ±12 小时搜索得到：

| 诊断 | 数量 |
|---|---:|
| HOME_TEAM_NAME_MISMATCH | 10 |
| AWAY_TEAM_NAME_MISMATCH | 19 |
| LEAGUE_NAME_MISMATCH | 8 |
| NO_API_FIXTURE / 现有 identity 无法确认 | 116 |
| MATCHED | 1 |

`NO_API_FIXTURE` 在这个机器分布中不能直接等于 API 真正缺失：例如“米亚尔比 vs 埃尔夫斯堡”与 `Mjallby AIF vs IF Elfsborg` 时间完全一致，但现有 identity 数据无法确认两支队。

因此 A/B/C 同时给出两个口径：

### 业务诊断口径（时间对齐高信号，不可直接自动绑定）

- **A：98** 场在数据库存在 ±10 分钟时间对齐候选。
- **B：56** 场无时间对齐候选，其中至少53场由后半日未同步直接造成。
- **C：97** 场有时间对齐候选但当前 Matcher 未匹配（98减去已成功1场）。

### 可自动绑定的保守 identity 口径

- 主客队 identity 同时命中：**9**。
- 其中当前 Matcher 成功：**1**。
- 两队已确认但被联赛强条件或其他现有条件拒绝：**8**。

## 6. 球队标准化审计

当前 Matcher 的 `teamAliases(name)` 只在输入名称与数据库列 **完全相等** 时读取该行的中英文别名；不会按 teamId 建立全局 identity，也不会读取 `TEAM_TRANSLATIONS` 内置字典。

| 期望 identity | 当前结果 | 原因 |
|---|---|---|
| 曼城 = Manchester City | **失败** | 库内是“曼彻斯特城 = Manchester City”，“曼城”未连通 |
| 巴黎FC = Paris FC | **失败** | TeamTranslation / FootballTranslation 无记录 |
| 女王公园巡游者 = QPR | **成功** | TeamTranslation 存在直接映射 |
| 女王公园巡游者 = Queens Park Rangers | **失败** | `Queens Park Rangers` 未加入 QPR 同一 identity |
| 国际迈阿密 = Inter Miami | **失败** | 库内中文是“迈阿密国际”，词序别名未连通 |
| 国际迈阿密 = Inter Miami CF | **失败** | `Inter Miami CF` 无记录；当前正则去 FC 也无法跨中英文连通 |

此外，`football_translation.ts` 在当前读取中出现明显的乱码文本，而 OfficialMatchMatcherService 本身也没有使用该内置字典。

## 7. 联赛条件审计

当前逻辑为：

```ts
homeAliases 交集非空
&& awayAliases 交集非空
&& leagueAliases 交集非空
```

因此联赛是第一层强匹配条件，不是消歧条件。已确认的失败例子：

```text
J2联赛 + 鸟栖砂岩 vs 甲府风林 + 18:25
J2 League + Sagan Tosu vs Ventforet Kofu + 18:30
```

两支队 identity 均命中，时差5分钟，但联赛 alias 未命中，被直接判定 UNMATCHED。

建议的优先级（本轮未实施）：

1. 主队 identity + 客队 identity + UTC Instant 时间窗口。
2. 联赛 identity 仅在出现多候选时消歧。
3. 仍有多候选则 `AMBIGUOUS`，不自动选择。

## 8. 时间容差和时区

- 当前 Matcher 容差：**±30分钟**。
- API-Football：Adapter 对 `fixture.date` 使用 `new Date(ISO)`，保存为 UTC Instant，这部分正确。
- 官方竞彩/北单：Provider 传入不带时区的北京时间字符串。Matcher 先执行 `new Date(value)`；在当前 Windows/Asia-Shanghai 运行环境下得到正确 Instant，但这依赖服务器本地时区，并非显式 `+08:00` 解析。
- 数据库比较的是 DateTime/Instant，不是格式化字符串。

时间样本还显示：竞彩开赛时间常与 API 完全一致；北单 XML 使用的 `endTime` 多为停售时间，常比 API 开赛时间早5分钟，当前 ±30分钟可覆盖该差异。

## 9. 最小修改方案（仅建议，未执行）

1. **修正指定日期补同步**：与正式同步一致，请求 `date=D` 和 `date=D+1`，合并后用 `[D 10:00+08, D+1 10:00+08)` UTC Instant 过滤。
2. **建立稳定 team identity**：优先 API teamId，再联合 TeamTranslation、FootballTranslation、内置字典和人工 alias；一个 identity 下保留多个中/英/简称。
3. **Matcher 两阶段化**：先用主客队 identity + 时间得到候选，联赛只用于消歧；不降低唯一性要求。
4. **显式解析时区**：官方时间统一附加 `+08:00`，再与 API UTC Instant 比较。
5. **重跑匹配前先补齐 Match**：先验证 00:00–10:00 数据库数量不再为0，再重跑 OfficialMatchMatcher，避免将同步缺口误诊为别名问题。

## 10. 预计修复后匹配率

- 只修复后半日同步：能够让原本必然缺失的53场进入候选层，但不会自动解决中英文 identity。
- 同时补齐官方队名 alias，并将联赛改为消歧条件：估计安全 `MATCHED` 可达 **85%–95%**（约131–146/154）。
- 剩余赛事应保持 `UNMATCHED/AMBIGUOUS` 等待人工确认，不应为追求100%而降低准确率。

## 11. 本轮停止点

本轮没有修改 Matcher、同步服务、Prisma、数据库数据或前端。建议等待确认后，先单独修复“指定业务日双自然日同步”，再以同一批154场重新测量 identity 匹配率。
