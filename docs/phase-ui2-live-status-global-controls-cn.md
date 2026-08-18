# Phase UI-2：Live Status、全局控件中文化与 Challenge 布局交付报告

交付日期：2026-08-11（Asia/Shanghai）  
最终结论：`PHASE_UI2_UX_STATUS_PASS`

## 1. Gangwon status root cause

江原FC vs 大阪钢巴的真实链路为：周二001 / 北单 `26084-0001-A110406` → Match `3015` → API-Football fixture `1567328` → Live Status V2 → Today DTO → 前端。

修复前，比赛开球时间为 `2026-08-11T10:30:00Z`（北京时间 18:30），数据库仍为 `SCHEDULED / NS`，`lastLiveSyncAt=null`，Today API 与前端均错误显示“未开始”。根因不是前端翻译，而是 `DISABLE_EXTERNAL_SCHEDULERS=true` 同时阻断了已验收的 Live Status V2 定时入口，因此 Provider 状态没有写回 Match。

安全 canary 首次读取到 Provider `ET / elapsed=108`，写回 `LIVE` 和真实比分 0:1；随后定时链继续推进，最终读取到 `AET / elapsed=120`，数据库写为 `FINISHED`，`lastLiveSyncAt=2026-08-11T13:12:01.274Z`。没有按时间猜测状态或比分。

## 2. Live Status V2 state

继续使用原有批量路径 `live=all + natural-date reconciliation`，没有新建第二套 Live 系统，也没有逐场高频 N+1。观测结果：Match 3015 从 ET/LIVE 正常推进到 AET/FINISHED；未来场次 Match 3028 / fixture 1607170 保持 `SCHEDULED`。

## 3. Scheduler state

保留总保护 `DISABLE_EXTERNAL_SCHEDULERS=true`。新增独立显式开关 `LIVE_STATUS_V2_CRON_ENABLED`：示例配置默认 `false`，仅 exact `true` 启用安全 V2 路径；legacy fixture/odds scheduler 未重新开启。执行路径保留 quota/rate guard、进程内重入保护，并增加 PostgreSQL advisory transaction lock，避免多实例重复运行。

## 4. Status stale-after-kickoff behavior

新增内部展示态 `STATUS_STALE_AFTER_KICKOFF`：当数据库仍为 `SCHEDULED` 且已超过开球 5 分钟，Today DTO 与详情页显示“状态更新中”，绝不显示“未开始”，也绝不伪造 LIVE 或 FINISHED。真实状态仍只能由 Provider / Live Status V2 写入。

## 5. Today auto refresh

Today 页面每 60 秒重新读取本地 `/matches/today`。页面请求不触发 Provider，同步职责仍在后端 scheduler。状态可从“未开始”自动切换为“进行中”，Provider 确认完赛后按原业务规则退出未结束列表。

## 6. Realtime page copy

删除 NestJS、本地数据库、external request 等开发文案，普通用户只看到“实时比分与比赛状态将自动刷新”等产品语言。

## 7. Realtime empty state

空状态改为“当前暂无进行中的比赛”，次级说明为“开赛后，实时比分和比赛状态将在这里显示”，不再使用巨大技术型空框。

## 8. Existing UI dependency audit

项目已有 Framer Motion、Lucide 和部分 Radix 组件。按既有技术栈新增轻量依赖：`@radix-ui/react-select`、`@radix-ui/react-popover`、`react-day-picker`、`date-fns`；未引入 Ant Design、Material UI 等大型 UI 框架。图表继续使用项目现有 ECharts。

## 9. AppSelect

新增共享组件 `frontend/src/components/ui/AppSelect.tsx`。深蓝 trigger、轻边框、focus ring、Chevron、Portal 浮层、选中 Check 与当前主题一致；空值通过内部 sentinel 安全处理，不改变业务值。

## 10. Select animation

浮层使用约 150ms 的 opacity / translate / scale 过渡，Chevron 展开旋转 180°，Check 使用轻量 fade/scale；没有复杂弹跳或大面积 blur 动画。

## 11. Select accessibility

Radix 提供方向键、Enter、Esc、Tab、焦点管理与 ARIA 语义；Portal 和 z-index 防止下拉层被父级 overflow 裁切。

## 12. AppDatePicker

新增 `frontend/src/components/ui/AppDatePicker.tsx`，使用 Radix Popover + react-day-picker。选择结果仍是赛事 `businessDate`，未改变北京时间 10:00 到次日 10:00 的后端业务窗口。

## 13. DatePicker Chinese locale

使用 `zh-CN` locale，显示“2026年8月”、星期“一 二 三 四 五 六 日”以及“今天”“清除”；不再使用浏览器白底原生日期控件。

## 14. DatePicker animation

Popover 使用轻量 fade/slide/scale，日期选中为青蓝圆角高亮，今天使用细描边；390px 下宽度受 viewport 限制。

## 15. Global select replacement scope

扫描 `frontend/src` 后已无业务原生 `<select>` 或 `input type=date`。欧赔、亚盘、大小球、赔率详情、AI 分析筛选、AI 精选和个人虚拟挑战均复用 AppSelect；Today 原有按钮型筛选继续使用其适合移动端的非原生交互。

## 16. AI Analysis Chinese

今日 AI 分析与比赛详情统一显示“置信度”“模型优势”“数据完整度”“最可能比分”“AI 与市场”“赛前数据校验”等中文文案，未修改后端 enum。

## 17. AI Featured Chinese

`/ai-analysis/featured` 的标题、排序、标签、风险、空状态与说明均为中文，并复用同一 AnalysisCard、AppSelect 和 RiskFlagLabel。

## 18. Model page Chinese

`/ai-analysis/model` 的模型集成、防止未来数据干扰、概率输出和风险说明均为中文；专业名词采用“泊松模型（Poisson）”形式保留必要术语。

## 19. League/Team mapping reuse

AI 页面继续消费后端 Analysis DTO 中现有 `leagueNameZh`、`homeTeamNameZh`、`awayTeamNameZh`，即复用 LeagueMapping / MatchDisplayDTO / TeamAlias 链路，没有建立第二套前端联赛或球队字典。

## 20. RiskFlag translation

新增共享 `RiskFlagLabel`，统一翻译 LOW_DATA_COMPLETENESS、STALE_ODDS、MODEL_DISAGREEMENT、LOW_MARKET_COVERAGE、NO_STANDINGS、NO_FORM、HIGH_MARKET_VOLATILITY 等风险码。`AVAILABILITY_UNKNOWN` 返回 null，普通用户不可见；后端语义和 Feature Contract 不变。

## 21. Challenge form Select

个人挑战的虚拟本金、周期、目标倍数和风险模式均使用 AppSelect，显示稳健/平衡/激进等中文选项。当前产品允许市场固定为已有真实 Sporttery 市场，因此没有额外伪造可选市场。

## 22. Chart size

挑战资产图桌面高度 430px、移动端 360px；图表卡占桌面主区域约 2/3，日历约 1/3，实际绘图区覆盖卡片绝大部分，不再缩成小横线。

## 23. Chart responsive

ECharts 容器 `width:100%`，通过 ResizeObserver 调用 resize；父容器使用 `minmax(0, ...)`、`min-w-0` 和安全 overflow，390px 校验 `scrollWidth === viewportWidth`。

## 24. Chart axis/legend

X 轴固定覆盖第1天至第30天，Y 轴使用“虚拟资产”和 `¥` 金额格式；保留“当前虚拟资产”“目标曲线”两条中文图例，使用青色实线与紫色虚线匹配主题。只有 Day1 数据时仍展示完整 30 日目标空间。

## 25. Challenge Calendar size

桌面采用 Chart `2fr` / Calendar `1fr`，日历为紧凑 6 列 30 日网格；移动端自然堆叠，不挤压图表。

## 26. Challenge Calendar Chinese

标题为“挑战日历”；WIN、LOSS、NO_ACTION、VOID、PENDING、UPCOMING 映射为盈利、亏损、未出手、作废、待结算、未开始，hover tooltip 同样使用中文。

## 27. Day1 NO ACTION display

`NO_ACTION_LOCKED` 对普通用户显示“未出手”。没有 Combo 时今日计划显示“今日未产生符合模型条件的正式方案，未出手”，不显示 raw enum 或“锁定组合赔率”。

## 28. Desktop screenshots

1440×900 真实登录态截图：

- `docs/screenshots/phase-ui2/today-desktop.png`
- `docs/screenshots/phase-ui2/odds-european-desktop.png`
- `docs/screenshots/phase-ui2/odds-asian-desktop.png`
- `docs/screenshots/phase-ui2/ai-analysis-desktop.png`
- `docs/screenshots/phase-ui2/ai-featured-desktop.png`
- `docs/screenshots/phase-ui2/ai-model-desktop.png`
- `docs/screenshots/phase-ui2/challenge-desktop.png`

## 29. Mobile screenshots

390×844 真实登录态截图：

- `docs/screenshots/phase-ui2/today-mobile.png`
- `docs/screenshots/phase-ui2/odds-european-mobile.png`
- `docs/screenshots/phase-ui2/odds-asian-mobile.png`
- `docs/screenshots/phase-ui2/ai-analysis-mobile.png`
- `docs/screenshots/phase-ui2/ai-featured-mobile.png`
- `docs/screenshots/phase-ui2/ai-model-mobile.png`
- `docs/screenshots/phase-ui2/challenge-mobile.png`

14 个页面视口均通过：无登录重定向、无横向溢出、无 `AVAILABILITY_UNKNOWN` 暴露。

## 30. External request cost

定向修复 canary 使用 1 次 Provider 请求。后端观察窗口内 Live Status V2 共执行 28 个 tick，其中 Provider 请求计数 17、最大单 tick 3、失败 0，并在 Match 3015 完赛后停止轮询该场；本阶段 Live 状态链合计记录成本 18。最终 audit-only 回归成本为 0。没有开启新数据源或逐 fixture N+1。

## 31. Phase6 protection

未修改 Phase6 Bootstrap、Matcher、联赛/球队解析规则、Sporttery Odds Contract 或 PREMATCH Odds Contract。Future canary 仍为 SCHEDULED，证明未用时间批量误改未来场次。

## 32. Historical Form protection

未启动 Phase7E.2，未修改 Historical Form budget、MATCH_FEATURE_V2、70/60 gate、Feature applicability、Combo、Challenge 结算或历史数据。既有 Phase7E Main canary 的 Historical 成本保持 14；继续等待 2026-08-12 10:00（北京时间）之后再处理下一阶段。

## 33. Build

以下全部 PASS：

- `frontend npm run build`
- `frontend npx tsc --noEmit`
- `backend npm run build`
- `backend npx tsc --noEmit`
- `backend npx prisma validate`
- Phase UI-2 目标文件 ESLint（0 error / 0 warning）
- `backend npm run test:phase-ui2-live-status`（完赛态与未来场次，外部成本 0）
- `frontend npm run test:phase-ui2-visual`（14 个真实登录态视口，failures=[]）

## 34. Final conclusion

真实 Live Status 链已恢复并完成 `SCHEDULED → LIVE/ET → FINISHED/AET` 生命周期验证；过期开赛前状态有“状态更新中”安全兜底；Today 本地自动刷新、全局 Select/DatePicker、AI 中文化、RiskFlag、Challenge 图表/日历与桌面/移动端均通过验收。

**PHASE_UI2_UX_STATUS_PASS**

