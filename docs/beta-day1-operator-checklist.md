# Beta Day-1 Operator Checklist

## 每天开始

- 打开 Admin → Beta Analytics，确认 Operational Health、Beta `ENABLED`、容量、SMS、待确认订单、Membership、5xx 和 Incidents。
- 期望配置：`PAID_BETA_ENABLED=true`、`PAID_BETA_MAX_USERS=20`、`PAYMENT_MODE=ALIPAY_MANUAL`、`AUTO_PAYMENT_CONFIRM=false`、`AUTO_EXECUTION=false`、`SMS_PROVIDER=ALIYUN_PNVS`。
- GREEN 可继续运营；YELLOW 需要关注；RED 建议暂停新增购买并人工排查。系统不会自动修改开关或业务数据。

## 每次付款声明

1. 打开待确认订单，核对订单号、脱敏用户、套餐与金额。
2. 人工查看支付宝真实到账。未查到真实到账时禁止 Confirm，保持 WAITING 或使用既有 payment-not-found/cancel 流程。
3. 只有真实到账后才人工确认；随后核对订单为 PAID、会员生效且无 Membership Incident。

## Incident

- 先核查真实来源，再在 Incident Center 点“确认”；处理完成后点“关闭”。两项操作均进入 Admin Audit。
- Incident 只提供建议，禁止用它自动确认付款、退款、修改 Cohort、会员或 Beta Gate。

## 每天结束

- 记录 New Users、Beta Users、Orders、Confirmed、Revenue、Pending、PRO、PRO+、SMS Health 和 Incidents。
- 在 Beta Operations 使用“每日快照”接口/操作留存当日聚合值；源数据仍是 User、Order、Membership、SMS Events 与 HTTP Logs。

## Emergency Shutdown

仅在运营负责人决定后人工执行：设置 `PAID_BETA_ENABLED=false`，重启 Backend，再确认 Launch Status 为 DISABLED。保留已有会员和 Pending Orders；不得通过前端按钮直接修改 `.env`。
