# KickLens Paid Beta Operator SOP

## 1. 开放 Paid Beta

开放前逐项确认：

1. Phase 8.3.4.5 报告状态为 `READY_FOR_OPERATOR_PAID_BETA_ENABLE`。
2. 部署环境明确配置 `PAID_BETA_MAX_USERS=20`。
3. Admin 账号能够正常访问 `/admin`、用户管理和待确认付款。
4. PRO 月付 ¥99 与 PRO+ 月付 ¥199 的 Production QR 均为 ACTIVE，映射正确。
5. SMS Health 显示 `ALIYUN_PNVS / REAL`。
6. `PAYMENT_MODE=ALIPAY_MANUAL`。
7. `AUTO_PAYMENT_CONFIRM=false`。
8. `AUTO_EXECUTION=false`。
9. 由运营人员人工设置 `PAID_BETA_ENABLED=true`。
10. 当前配置由 Backend 启动时加载，因此修改后重启或重新部署 Backend。
11. 在 Admin Dashboard 确认 Beta Status 为 ENABLED、Capacity 数字正确、支付与 SMS 健康。

禁止通过本 SOP 自动改开关；每次开启都必须是运营人员的明确操作。

## 2. 添加或移出 Beta 用户

添加：

1. 打开 Admin → 用户管理。
2. 使用手机号或用户 ID 找到目标用户，核对脱敏手机号、状态和当前套餐。
3. 确认用户状态为 ACTIVE，并查看 Paid Beta Capacity 剩余名额。
4. 将 cohort 从 NORMAL 调整为 PAID_BETA，并确认操作提示。
5. 刷新页面，确认人数未超过上限，Audit 中存在 `BETA_COHORT_ADD`。

移出：

1. 将 PAID_BETA 调整为 NORMAL，并确认操作提示。
2. 确认 Audit 中存在 `BETA_COHORT_REMOVE`，Capacity 已释放一个名额。
3. 已支付的 PRO / PRO+ 会员不会被取消，将继续有效至 expiresAt；移出只关闭后续购买资格。

不要直接在数据库手工更新 cohort。系统故障下如必须执行紧急数据库操作，应先保留快照、记录操作人和原因，并在恢复后补录审计。

## 3. 人工付款确认

1. 打开 Admin → 待确认付款。
2. 按订单号核对脱敏手机号、套餐、金额、提交时间和等待时长。
3. PRO_MONTHLY 应为 ¥99.00；PRO_PLUS_MONTHLY 应为 ¥199.00。
4. 在支付宝商家账单中确认真实到账和准确金额。
5. 点击“确认到账”，再次核对弹窗中的脱敏手机号、订单号、套餐、金额与提交时间。
6. 仅在确认真实到账后点击“确认到账并开通”。
7. 确认订单变为 PAID、会员即时生效，并检查 Admin Audit。

禁止因用户口头说明或截图直接确认到账。金额不一致、重复付款或无法找到付款时，使用现有 Issue、暂未查到或取消流程。

## 4. 误确认处理

1. 不要删除订单。
2. 不要直接修改数据库中的 PAID 状态或会员到期时间。
3. 使用现有 Refund / Membership Admin 流程处理。
4. 保留原确认、退款和会员变更 Audit。
5. 如影响多个用户，立即执行 Emergency Beta Shutdown。

## 5. Emergency Beta Shutdown

触发条件包括：订单异常、二维码错误、会员权限异常、短信大面积失败、Admin Confirm 故障或严重数据错误。

关闭步骤：

1. 运营人员人工设置 `PAID_BETA_ENABLED=false`。
2. 重启或重新部署 Backend，使启动时配置重新加载。
3. 在 Admin Dashboard 确认 Beta Status 为 DISABLED。
4. 使用 NORMAL 和 PAID_BETA 测试账号确认会员中心的新购买入口关闭。
5. 确认已有有效会员及 expiresAt 未变化。
6. 确认既有 WAITING_MANUAL_CONFIRMATION 订单仍可在 Admin 查看和人工处理。
7. 检查 Production QR 映射，但不要在未确认原因前替换或删除二维码。
8. 记录关闭时间、操作人、原因和后续处理结果。

Kill Switch 只阻止新的真实 Beta 订单，不会自动确认、取消或退款，也不会删除已有会员。`AUTO_EXECUTION` 必须始终保持 false；它不是 Paid Beta Kill Switch。

## 6. Paid Beta 启用后的每日操作

每日开始处理前，在 Admin Dashboard 依次确认：

1. Beta Status 为 ENABLED，Capacity 不超过 `20 / 20`，Remaining 与 Capacity 一致。
2. Waiting Payment、Confirmed Orders、Failed / Cancelled Orders 无异常增长。
3. Active PRO 与 Active PRO+ 数量符合运营记录。
4. Production QR 的 PRO_MONTHLY 与 PRO_PLUS_MONTHLY 均为 HEALTHY。
5. SMS Health 为 `ALIYUN_PNVS / REAL`，最近发送与校验无持续失败。
6. Application Errors 中无 Payment、Membership Gate、Admin Authorization 或未处理异常。

订单处理必须遵循第 3 节：只有在支付宝商家账单确认真实到账且金额准确后，才能点击“确认到账并开通”。建议首批邀请按 3、5、10、20 的节奏逐步扩展；系统硬上限始终保持 20，禁止通过扩大上限解决运营排队问题。

每日结束前记录当前 Beta Users、Remaining Slots、Waiting Payment、Confirmed / Failed Orders、Active PRO / PRO+、SMS Health 与异常处理结果。任何自动支付、自动到账识别、自动会员开通或 `AUTO_EXECUTION=true` 都属于严重配置错误，应立即停止新增操作并按第 5 节执行 Emergency Beta Shutdown。
