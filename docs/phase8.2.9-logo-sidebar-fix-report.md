# Phase 8.2.9 Logo + Sidebar Fix Report

## Status

PASS

## Team Logo Coverage

- 统计日期：2026-08-13
- 官方赛事记录：38
- 官方球队位：76
- 唯一球队：66
- 真实队徽解析：76
- 视觉兜底：0
- 待处理：0
- 失败：0
- 真实队徽覆盖率：100%
- 视觉覆盖率：100%
- 聚合赛事页面运行态：35 场、70 个球队位，70 个真实图片均加载成功。

旧统计仅覆盖 `matchId` 已关联的 8 场赛事（16 个球队位），本次已改为官方市场赛事的全部可见球队位。完整逐项证据见 `phase8.2.9-team-logo-diagnosis.md`。

## Identity Resolver

- 新增 `OfficialTeamIdentityResolver`，解析不依赖 provider fixture 关联。
- 证据链仅接受维护别名、已验证别名、翻译映射、供应商缓存、历史资源或严格规范化名称。
- 维护别名优先于历史别名，已纠正“罗萨里奥中央/科林蒂安”曾命中其他球队的脏映射。
- 多候选不做模糊猜测，保持 `MULTIPLE_IDENTITY_CANDIDATES`。
- `TeamAlias` 增加联赛维度索引，解析时使用已验证联赛身份缩小候选范围。

## Logo Asset Persistence

- 新增 `OfficialTeamAsset`：保存 businessDate、官方球队名、联赛、canonicalTeamId、providerTeamId、logoUrl、source、status、verifiedAt、lastCheckedAt、retryCount。
- 每日启动补偿会重算全量官方球队位。
- 每 6 小时低频重试待处理/失败资源。
- 浏览器加载失败会调用 `/team-assets/broken`，记录 `BROKEN_LOGO_URL` 并进入后续重试。
- `REAL` 与 `FALLBACK` 明确区分；默认足球图标从不计入真实覆盖率。

## Sidebar State

- `desktopCollapsed` 与 `mobileOpen` 完全分离。
- 桌面状态只允许侧边栏切换按钮修改，写入 `ai-football.desktop-sidebar-collapsed`。
- 路由变化与菜单展开只更新激活/子菜单状态，不再修改桌面折叠状态。
- 策略复盘和其他页面挂载不会重置侧边栏。

## Toggle UI

- 按钮实际尺寸：32 × 32 px。
- 展开态使用向左箭头，收起态使用向右箭头。
- 外层 `overflow-visible`，按钮 `z-50`，不再被裁切。
- 动画 240ms，包含 hover、active、键盘 focus-visible 状态。
- 1440 与 1920 宽度下尺寸一致；移动端桌面侧栏隐藏，抽屉状态独立。

## Verification

- 后端构建：PASS
- 前端 Next.js 生产构建：PASS（35 路由）
- Prisma migration：PASS
- 官方列表接口：35 场 / 70 真实队徽 / 0 兜底
- 浏览器图片加载：70 / 70 成功
- 10 条桌面路由展开状态保持：100%
- 收起后进入策略复盘，状态保持：PASS
- 1440 / 1920 按钮完整显示：PASS
- 移动端与桌面状态隔离：PASS
- AUTO_EXECUTION：OFF

## Quality Gate

| Gate | Result |
|---|---:|
| 真实队徽覆盖率 ≥ 90% | 100% PASS |
| 视觉覆盖率 = 100% | 100% PASS |
| 路由切换状态保持率 = 100% | 100% PASS |
| Toggle 完整可见可点击 | PASS |
| AUTO_EXECUTION | OFF |

## Decision

READY_FOR_PHASE_8_3_1
