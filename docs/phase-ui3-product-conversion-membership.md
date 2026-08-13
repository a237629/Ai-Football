# Phase UI-3：产品转化、组合资格与会员体验

验收日期：2026-08-11（Asia/Shanghai）  
范围：首页、今日组合、AI 挑战、会员中心。真实 Phase 7F 未启动。

## 1. Combo qualification design

组合接口统一返回 `officialPlans`、`observationPlans` 与 `status`。状态仅允许 `OFFICIAL_AVAILABLE`、`OBSERVATION_ONLY`、`NO_PLAN`。资格在后端产生，前端不自行判定。

## 2. OFFICIAL

正式组合继续要求：标准化完整度至少 70、置信度至少 60、真实 Sporttery PRE_MATCH 当前赔率、比赛为 SCHEDULED、存在官方市场与真实分析快照。正式方案可以进入今日正式组合、公开挑战与正式统计。

## 3. OBSERVATION

观察组合仅从真实数据库快照即时构造，不写入正式组合表。每组至少两场不同比赛，要求真实且当前的 Sporttery 赔率、真实分析快照、Bookmaker 覆盖、MATCHED 官方身份且完整性审计无冲突。

## 4. No threshold regression

`minimumCompleteness=70` 与 `minimumConfidence=60` 未降低。观察层是独立资格层，不是正式门槛降级。

## 5. Today Combo copy

标题改为“今日组合”，副标题为“综合今日赛事基本面、体彩赔率与市场变化，筛选不同风险等级的组合方案。”普通用户不可见开发版本与内部枚举。

## 6. Market display translation

统一显示：胜平负、让球胜平负、比分、总进球、半全场；Selection 显示为主胜、平、客胜或会员可见。

## 7. Observation Combo

观察卡使用独立的琥珀色视觉层级，显示真实比赛、真实玩法、真实赔率与模型方向，并明确“不计入公开挑战战绩”。

## 8. Public Challenge protection

公开挑战取组合时再次由后端复核每条腿的完整度、置信度、Sporttery 来源与 PRE_MATCH 阶段。观察组合不是持久化正式计划，无法绑定 ChallengeDailyPlan。

## 9. Challenge observation

正式计划未出手且存在观察组合时，挑战页在正式计划下方显示“今日 AI 观察”；该区域不影响资产、P/L、ROI 或公开挑战记录。

## 10. Typography tokens

全局建立页面标题、区块标题、卡片标题、正文、次级文字与指标字号 token。目标页的页面标题为 28–32px、区块标题 20–24px、卡片标题 16–18px、正文 15–16px、次级文字 13–14px、指标 28–36px。

## 11. Small-text audit

扫描了 `text-[8/9/10/11/12px]`、`text-xs` 与 CSS 10/11/12px。技术徽标可在非目标旧页面保留；首页和 Phase UI-3 页面通过作用域 token 将用户核心文字下限固定为 13px。浏览器计算样式验收未发现小于 13px 的目标页正文。

## 12. Chart layout

图表 Header 单独显示当前虚拟资产与目标虚拟资产；图内只保留“资产曲线”和“目标曲线”图例。Axis/Legend 为 13px，Tooltip 为 14px，不再与 Header 指标重叠。

## 13. Calendar

日历数字为 14px；状态中文显示盈利、亏损、未出手、待结算、未开始、作废，Legend 为 13–14px。

## 14. Personal Challenge form

字段统一为初始虚拟资金、挑战周期、目标倍数、风险模式；全部使用 AppSelect 且 Label/Select 至少 14px。表单下方实时预览目标虚拟资产、单次最大虚拟投入、每日最大虚拟投入。

## 15. Dashboard Summary API

新增 `GET /dashboard/product-summary` 与登录态对应的 `GET /dashboard/me/product-summary`，统一返回 combo、publicChallenge、userChallenge、membership。首页产品区只调用这一组摘要 API。

## 16. Homepage Combo

所有用户可见风险模式、组合类型、总赔率、比赛数量、模型组合概率。FREE 的核心 Selection 由后端替换为 `LOCKED_FOR_PRO`，CTA 为“解锁完整方案”；会员进入今日组合。

## 17. Homepage Public Challenge

展示 Day、初始虚拟资产、当前虚拟资产、累计 P/L、今日状态与昨日结果，并可进入公开挑战。

## 18. Homepage Personal Challenge

仅当服务端会员概览返回 PRO_PLUS 且存在个人挑战时显示，包含当前资产、累计收益、Day 与今日状态。

## 19. Membership Overview API

新增 `GET /membership/overview`，返回 tier、startedAt、expiresAt、daysRemaining、entitlements、personalChallenge。数据库无真实开通时间时 startedAt 为 null；无真实到期时间时 expiresAt 与 daysRemaining 为 null。

## 20. Membership status

会员中心显示真实等级、开通时间、到期时间和剩余天数；缺失值显示“暂无真实记录”，不生成日期。

## 21. Challenge asset display

个人挑战卡显示名称、初始虚拟资金、当前虚拟资金、累计 P/L、ROI、Day 与今日状态，金额均明确为虚拟资产。

## 22. Entitlements

权益来自 MembershipFeatureGateService 的真实分层结果，并按层级累积：今日完整组合、AI 完整分析、赔率历史、公开挑战方案、个人挑战与高级指标。

## 23. Paywall

正式 Selection 的 Paywall 在后端 DTO 执行；前端按钮只是呈现服务端结果。个人挑战与实验继续由后端 `require(PRO_PLUS)` 拒绝未授权请求。

## 24. FREE

可见首页组合价值摘要、观察组合、公开挑战与基础权益；正式方案核心 Selection 隐藏，个人挑战不可创建。

## 25. PRO

可读取完整分析、完整组合、公开挑战当前方案、赔率历史与市场变化；不能创建个人挑战。

## 26. PRO_PLUS

继承 PRO 权益，并可使用个人挑战、交易实验室、实验记录与高级指标。

## 27. Desktop

1440×900 对首页、今日组合、AI 挑战、会员中心逐页截图验收：无横向溢出、无小于 13px 的核心文字、内容加载完成。截图位于 `docs/assets/phase-ui3/*-desktop.png`。

## 28. Mobile

390×844 对同四页逐页验收：无横向溢出、无下拉框裁切、无核心小字不可读。截图位于 `docs/assets/phase-ui3/*-mobile.png`。

## 29. PhaseUI2 protection

`test:phase-ui2-live-status` 返回 PASS；Live Status 未重构，外部请求成本为 0。

## 30. Phase7E2 protection

未执行 Historical Form Phase 7E.2，继续等待 2026-08-12 10:00；没有改动历史形态回填逻辑。

## 31. Build

- backend build：PASS
- frontend build：PASS
- backend `tsc --noEmit`：PASS
- frontend `tsc --noEmit`：PASS
- `prisma validate`：PASS
- Phase UI-3 source audit：PASS
- FREE / PRO / PRO_PLUS permission test：PASS
- 1440×900 / 390×844 visual test：PASS

## 32. Final conclusion

正式门槛未回归；观察组合完成并与公开挑战资产彻底隔离；四页已完成中文产品化、字号系统、转化模块、真实会员状态和后端权限门禁；桌面与移动验收通过。Phase 7F 未启动。

**PHASE_UI3_PRODUCT_CONVERSION_PASS**
