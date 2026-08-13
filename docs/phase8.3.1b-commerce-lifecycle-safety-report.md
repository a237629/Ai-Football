# Phase 8.3.1B Commerce Lifecycle Safety Report

## Status

PASS — `READY_FOR_PHASE_8_3_2`

实现范围仅包含商业订阅生命周期与会员中心展示。既有套餐、价格、权益矩阵、AI 模型、Historical Form、赔率、比赛聚合、Combo 与 Observation 均未修改。

## Payment Mode

- `PAYMENT_MODE=SANDBOX`
- `WECHAT_PAY_ENABLED=false`
- `ALIPAY_ENABLED=false`
- `STRIPE_ENABLED=false`
- `AUTO_EXECUTION=false`
- Sandbox 支付/退款接口在非 Sandbox 模式下返回 404，不会进入真实支付链路。

## Order State Machine

统一由 `OrderStateMachine.transition()` 处理：CREATED 到待支付、待支付到支付/取消/过期/失败、支付到退款中、退款中到退款完成/失败。非法转换返回 `INVALID_ORDER_STATE_TRANSITION`，状态更新使用状态与版本双条件阻止竞争写覆盖。

## Payment Atomicity

支付成功在一个 Serializable 数据库事务内完成事件幂等校验、订单归属/状态检查、订单状态转换、订阅激活/续费、会员投影、审计写入和事件 processed 标记。事件唯一键为 `provider + eventId`。

并发 Canary 使用两次 `Promise.all` 同事件回调：两次调用均安全返回，最终仅一个 PaymentEvent、一个有效订阅、一个已支付订单。

## Renewal and Upgrade

- 同档续费更新原订阅，不重复创建订阅。
- 有效订阅从原 `currentPeriodEnd` 顺延；月/年日期对月末做安全截断。
- PRO 升级 PRO+ 立即生效，投影按 PRO+ > PRO > FREE 选择唯一展示等级。
- SubscriptionUpgrade 保存 previous/new plan 与 previous/new period end。

## Cancel / Resume / Expiry

- `POST /api/subscription/cancel` 仅设置到期取消，当前周期保持 ACTIVE。
- `POST /api/subscription/resume` 在到期前撤销取消。
- 每小时 Lifecycle Scheduler 支持注入测试时间，到期后事务化标记、审计和投影降级。

## Refund and Fallback

- `POST /api/sandbox/payment/{orderNo}/refund` 支持事件幂等。
- 订单依次 PAID -> REFUND_PENDING -> REFUNDED。
- PRO+ 退款且旧 PRO 仍有效时自动回退 PRO，否则回退 FREE。

## Failure, Isolation and Tamper Safety

- FAILED、CANCELLED、EXPIRED 订单不会激活权益。
- 订单查询、支付、退款、取消都校验 JWT 用户归属。
- Profile DTO 不接受 membership/plan 字段。
- 客户端 amount、plan、membershipTier 不参与权威定价和权益计算。
- 篡改回归：PRO 月付始终 9900 分；PRO+ 年付始终 209900 分。

## Audit and Projection

验证覆盖 ORDER_STATE_CHANGED、SUBSCRIPTION_ACTIVATED、SUBSCRIPTION_RENEWED、SUBSCRIPTION_UPGRADED、CANCEL_AT_PERIOD_END_SET、SUBSCRIPTION_RESUMED、SUBSCRIPTION_EXPIRED、SUBSCRIPTION_REFUNDED。

MembershipProjectionService 按有效商业订阅重建 Membership 与 User projection；FREE 配额保持原规则，PRO/PRO+ 为 unlimited。

## Membership UI

会员中心新增当前订阅状态/到期时间、到期取消与恢复确认弹窗、当前周期不立即失权说明，以及订单历史与全中文状态。

## Canary Results

| Canary | Result |
|---|---|
| A 激活与服务端定价 | PASS |
| B 同档续费顺延 | PASS |
| C 取消与恢复 | PASS |
| D 到期降级 | PASS |
| E PRO 升 PRO+ 后退款回退 PRO | PASS |
| F 并发回调幂等 | PASS |
| G 跨用户隔离与 Body/金额篡改 | PASS |
| H 失败/取消/过期订单不授权 | PASS |

## Regression

- Backend build: PASS
- Frontend production build: PASS（35 routes）
- Phase 8.3.1 pricing / entitlement: PASS
- Match aggregation + detail route: PASS（31/31 detail HTTP 200）
- Current counts: JC 10, BD 28, overlap 7, union 31
- AUTO_EXECUTION: OFF

## Decision

`READY_FOR_PHASE_8_3_2`
