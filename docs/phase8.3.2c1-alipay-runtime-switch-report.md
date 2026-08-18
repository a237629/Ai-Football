# Phase 8.3.2C-1 Report

## Runtime

- PAYMENT_MODE: `ALIPAY_MANUAL`
- envSource: `backend/.env`, loaded at backend runtime from the backend working directory; confirmed through the live `/membership` response.
- backendRestarted: YES — current build listening on port 3001.
- frontendRestarted: NOT_REQUIRED — the frontend renders the mode returned by the backend; the running Next dev server picked up source changes, and the production build passed.

## QR

- PRO_MONTHLY_ACTIVE: 1 (`¥99`, NON_TEST)
- PRO_PLUS_MONTHLY_ACTIVE: 1 (`¥199`, NON_TEST)
- realQrOnly: YES — the displayed order QR equals the database ACTIVE QR bound to that product; no TEST path was used.

## Membership UI

- sandboxButtonVisible: NO (MUST_BE_NO)
- sandboxCopyVisible: NO (MUST_BE_NO)
- PROButton: `立即开通 PRO`
- PROPlusButton: `立即开通 PRO+`
- authority: live backend `/membership.paymentMode`; no localStorage or frontend constant determines the payment mode.

## PRO Flow

- createOrder: PASS — `POST /api/subscriptions/orders` with only `{ "productCode": "PRO_MONTHLY" }`.
- initialStatus: `PENDING_PAYMENT`
- paymentPage: `/payment/alipay/{orderNo}` PASS
- qrAmount: `¥99`
- membershipAfterCreate: `FREE`
- membershipAfterSubmit: `FREE`
- orderAfterSubmit: `WAITING_MANUAL_CONFIRMATION`
- refresh/relogin: remains `FREE`

## PRO+ Flow

- createOrder: PASS — server-authoritative `PRO_PLUS_MONTHLY` order.
- paymentPage: `/payment/alipay/{orderNo}` PASS
- qrAmount: `¥199`
- membershipAfterCreate: `FREE`
- initialStatus: `PENDING_PAYMENT`

## Admin Pending

- PROVisible: PASS — `WAITING_MANUAL_CONFIRMATION` was present in the same paginated Admin data source.
- PROPlusVisible: PASS — PRO+ manual order was present in the Admin order source; it was not submitted to avoid implying a real payment.
- adminConfirm: NOT_CALLED. The unpaid PRO smoke order was cancelled through the protected Admin API; the unpaid PRO+ order was cancelled through the user order state-machine API.

## Sandbox Isolation

- sandboxEndpoint: `404 SANDBOX_PAYMENT_DISABLED`
- expected: DISABLED
- sandboxFreeUpgradePossible: NO (MUST_BE_NO)
- protected endpoints checked: sandbox pay, sandbox fail and sandbox refund.

## Security

- amountServerAuthority: PASS — order and QR amounts equal `SubscriptionProduct.amount` (9900/19900); the client sends no amount.
- ownership: PASS — payment order lookup/submission is scoped to authenticated `userId`.
- adminConfirmRequired: PASS — user declaration only changes the order to `WAITING_MANUAL_CONFIRMATION`.
- sandbox cancellation response: fixed to return serializable `{ orderNo, status }` after the state-machine transaction, avoiding a `BigInt` response serialization 500.

## Existing Sandbox Test User

- handling: unchanged. No existing Sandbox-upgraded user or commercial history was mutated. A new temporary FREE TEST user was used.
- noDirectDbMutation: YES. Order cancellation used existing lifecycle APIs. The temporary Canary user/orders were removed by the dedicated test cleanup after the assertions.
- cleanup verification: 0 temporary users, 0 temporary orders and 0 temporary waiting orders remain.

## Verification

- real browser smoke: PASS
- backend production build: PASS
- frontend production build: PASS
- targeted ESLint: PASS with one pre-existing unused legacy component warning
- Phase 8.3.2A regression: PASS
- Phase 8.3.2B regression: PASS
- QR post-regression restoration: PASS — the older 8.3.2A QR-switch Canary moved real QRs to STANDBY, so IDs 23/24 were restored via the protected Admin QR API with transaction/audit; no direct database update was used.

## Payment Flags

- `PAYMENT_API_ENABLED=false`
- `AUTO_PAYMENT_CONFIRM=false`
- `ALIPAY_OPEN_API=false`
- `WECHAT_PAY_ENABLED=false`
- `ALIPAY_ENABLED=false`
- `STRIPE_ENABLED=false`

## AUTO_EXECUTION

OFF

## Decision

- [x] Runtime PAYMENT_MODE=ALIPAY_MANUAL
- [x] PRO真实 ACTIVE QR = 1
- [x] PRO+真实 ACTIVE QR = 1
- [x] Sandbox按钮完全消失
- [x] Sandbox文案完全消失
- [x] 点击购买不会直接获得会员
- [x] PRO点击后进入 ¥99 支付宝付款页
- [x] PRO+点击后进入 ¥199 支付宝付款页
- [x] 用户点击我已付款后仍不获得会员
- [x] WAITING_MANUAL_CONFIRMATION 正常
- [x] 管理员后台可看到待确认付款
- [x] Sandbox API 在 ALIPAY_MANUAL 下无法调用
- [x] 普通用户无法绕过支付免费开会员
- [x] AUTO_EXECUTION OFF

**READY_FOR_REAL_PAYMENT_SMOKE**
