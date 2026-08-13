# Phase 8.3.2A Report

## Status

PASS（代码、迁移与隔离 Canary） / BLOCKED（真实收款码与生产开关尚未配置）

## Payment Mode

ALIPAY_MANUAL 已实现；当前本地运行配置仍回退为 SANDBOX。

## Products

PRO_MONTHLY:

- price: ¥99.00（9900 分，服务端 SubscriptionProduct 权威定价）
- qrActive: NO（Canary QR 已清理，等待管理员上传真实收款码）

PRO_PLUS_MONTHLY:

- price: ¥199.00（19900 分，服务端 SubscriptionProduct 权威定价）
- qrActive: NO（Canary QR 已清理，等待管理员上传真实收款码）

年度 Product 保留，但人工支付模式 purchaseEnabled=false。

## QR Management

- uploaded: PASS（PNG/JPG/JPEG/WEBP，最大 5MB）
- active: PASS（同 provider + product 仅一个 ACTIVE）
- standby: PASS
- switchTest: PASS
- oldOrderContextPreserved: PASS（订单绑定创建时 QR，不受后续切换影响）
- productionQrUploaded: NO

## Order Flow

- created: PASS
- pending: PASS
- manualSubmitted: PASS
- adminConfirmed: PASS
- paid: PASS
- repeatedSubmit: PASS（submittedAt 仅首次写入）
- concurrentAdminConfirm: PASS（两次并发确认均幂等，单确认记录/单 PaymentEvent）

## User Experience

- extraPaymentForm: NO
- transactionIdRequired: NO
- screenshotRequired: NO
- manualDataEntry: NO
- mobileLargeQr: YES
- alipayDeepLink: NO

## Authorization

- userSubmitGivesMembership: NO
- adminConfirmRequired: YES
- ownership: PASS

## Admin Security

- normalUserConfirmAttempt: 403
- adminJwtRoleCheck: PASS
- adminAudit: PASS

## Membership

- PRO activation: PASS
- PRO+ activation: PASS
- renewal: PASS（从 currentPeriodEnd 顺延且重复确认不重复延期）
- activationTime: 管理员确认到账时间
- entitlementCacheInvalidate: PASS

## Refund

- manualRefundRecord: PASS
- membershipProjection: PASS
- renewalRefundRestoresPreviousPeriod: PASS
- automaticAlipayRefundApi: OFF

## Conflict Handling

- sameAmountConflict: 支持 POSSIBLE_PAYMENT_CONFLICT / ManualPaymentIssue 人工标记
- duplicatePayment: 支持 DUPLICATE_PAYMENT 人工问题单
- amountMismatch: PASS（不能确认正常到账，可记录 AMOUNT_MISMATCH）
- paymentNotFound: PASS（仅增加 reviewCount，订单保持 WAITING）

## UI

- membership: PASS（月付购买/续费，无自动续费文案）
- payment: PASS（Dark/Cyan、二维码、单一“我已付款”按钮）
- confirmation: PASS（付款确认中与服务时段提示）
- admin: PASS（待确认、全部订单、收款码管理）

## Payment Service Hours

- timezone: Asia/Shanghai
- serviceHours: 09:00-23:30
- nightMessage: PASS

## Regression

- matches: HTTP Canary 受旧后端进程 404 阻塞；代码构建通过
- JC_BD: 数据 Canary PASS（现有数据下竞彩源同步与幂等通过）
- details: HTTP Canary 受旧后端进程 404 阻塞
- odds: 数据 Canary PASS
- logos: 未发现支付模块交叉修改；原专项脚本未配置 npm 命令
- AI: HTTP Canary 受旧后端进程 404 阻塞
- challenge: 竞彩 Canary 保持 NO_ACTION_LOCKED
- sidebar: 编译 PASS；仅 ADMIN 增加支付管理入口
- profile: 未修改，前端生产构建 PASS
- commercialLifecycle8.3.1B: PASS

## Real Payment API

- ALIPAY_OPEN_API: OFF
- WECHAT: OFF
- STRIPE: OFF
- unofficialPaymentMonitor: OFF

## AUTO_EXECUTION

OFF

## Validation

- Prisma migration deploy: PASS
- Backend production TypeScript build: PASS
- Frontend Next.js 16 production build: PASS
- Changed-file ESLint: PASS（0 errors）
- Phase 8.3.2A database Canary: PASS
- Phase 8.3.1B commercial regression: PASS

## Decision

BLOCKED

代码已经满足人工支付 Beta 的安全边界，但在以下两项完成之前，不允许宣告 READY_FOR_MANUAL_PAYMENT_BETA：

1. 管理员分别上传 PRO ¥99 与 PRO+ ¥199 的真实支付宝商家固定金额收款码，并各自设为 ACTIVE。
2. 生产环境设置 `PAYMENT_MODE=ALIPAY_MANUAL`，保留 `AUTO_EXECUTION=false`，重启后端并完成一次不真实扣款的页面/权限冒烟检查。

完成后重新运行 `npm run test:phase8.3.2a --workspace backend`，并确认数据库中两个产品各有且仅有一个真实 ACTIVE QR，方可改为：

READY_FOR_MANUAL_PAYMENT_BETA
