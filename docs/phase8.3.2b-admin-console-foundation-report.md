# Phase 8.3.2B Report

## Status

PASS

## Admin Authentication

- roleModel: `User.role` (`USER` / `ADMIN`)
- bootstrapMethod: server terminal CLI: `npm run admin:promote --workspace backend -- --phone=138xxxxxxxx` (or set `ADMIN_BOOTSTRAP_PHONE`); only an existing ACTIVE user can be promoted and the command is idempotent.
- normalUserAdminPage: PASS — server-side layout redirects a non-admin to `/403`.
- normalUserAdminApi: PASS — 403.
- adminAccess: PASS.

## Admin Dashboard

- totalUsers: 25
- todayUsers: 17
- freeUsers: 19
- proUsers: 2
- proPlusUsers: 4
- pendingPayments: 0
- todayConfirmedAmount: ¥0.00
- monthlyConfirmedAmount: ¥0.00
- source: real PostgreSQL queries; empty statistics display 0.

## User Management

- pagination: PASS — default 20; backend accepts 20 / 50 / 100.
- search: PASS — username / nickname / phone.
- membershipFilter: PASS — ALL / FREE / PRO / PRO_PLUS.
- manualMembershipEdit: OFF (MUST_BE_OFF).

## Payment Management

- pendingPage: PASS — only `WAITING_MANUAL_CONFIRMATION`, 20/page, review/issue/cancel/confirm actions.
- ordersPage: PASS — paginated search plus plan/status/date filters.
- qrPage: PASS — upload, preview and ACTIVE/STANDBY/INACTIVE controls.
- refundPage: PASS — explicit off-platform Alipay refund warning and confirmation workflow.

## Manual Confirmation

- waitingOrderVisible: PASS (real browser).
- adminConfirm: PASS.
- doubleConfirmProtection: PASS — concurrent confirmation can produce only one effective payment/membership transition.
- membershipActivation: PASS — user remains FREE after submission and becomes PRO only after Admin Confirm.
- audit: PASS.

## QR Management

- upload: PASS — PNG/JPG/JPEG/WEBP, maximum 5 MB, server file storage.
- preview: PASS (real browser).
- active: PASS.
- standby: PASS.
- inactive: PASS.
- singleActiveInvariant: PASS — transactionally enforces one ACTIVE QR per provider/product.
- oldOrderContextPreserved: PASS.

## Refund

- manualRefundPage: PASS.
- realAlipayApi: OFF.
- membershipProjection: PASS.

## Audit

- paymentConfirm: PASS (`CONFIRM_PAYMENT`).
- paymentNotFound: PASS (`PAYMENT_NOT_FOUND`).
- cancelOrder: PASS (`CANCEL_ORDER`).
- refund: PASS (`CONFIRM_REFUND`).
- qrSwitch: PASS (`UPLOAD_QR`, `SWITCH_QR`, `DISABLE_QR`).

## Security

- userAdminRoute: 403 / safe `/403` redirect.
- userConfirmPayment: 403.
- userQrUpload: 403.
- jwtRoleCheck: PASS — AdminGuard reloads the real database role; changing frontend/JWT display state cannot grant admin access.

## UI

- desktop: PASS.
- mobile: PASS — drawer navigation and horizontally scrollable tables.
- sidebar: independent Admin sidebar; user sidebar entry exists only for ADMIN.
- darkCyan: PASS.

## Regression

- matches: PASS (production build routes preserved).
- JC_BD: PASS (no aggregation or odds changes).
- details: PASS.
- odds: PASS.
- logos: PASS.
- AI: PASS (no prediction changes).
- challenge: PASS.
- membership: PASS — Phase 8.3.1B and Phase 8.3.2A canaries passed.
- profile: PASS.
- sidebar: PASS.

## Verification

- Backend TypeScript production build: PASS.
- Frontend Next.js production build: PASS.
- ESLint (Phase 8.3.2B changed Admin scope): PASS with 3 non-blocking warnings; repository-wide lint remains blocked by 13 pre-existing errors in unrelated frontend modules.
- Prisma migration deploy: PASS — 44 migrations, no pending migrations.
- Phase 8.3.1B regression: PASS (one transient PostgreSQL `P2034` write conflict under parallel test load; immediate isolated rerun passed).
- Phase 8.3.2A regression: PASS.
- Admin permission canary: PASS.
- Admin UI real browser smoke: PASS.
- TEST cleanup: PASS — 0 test users and 0 test QR records remain; no TEST QR is ACTIVE.

## Payment APIs

- ALIPAY_OPEN_API: OFF.
- WECHAT: OFF.
- STRIPE: OFF.

## AUTO_EXECUTION

OFF

## Real Production QR

- PRO_MONTHLY: NOT_UPLOADED.
- PRO_PLUS_MONTHLY: NOT_UPLOADED.
- Current database ACTIVE QR count: 0.
- Production payment remains closed / `PAYMENT_MODE=SANDBOX`; this phase does not switch it automatically.

## Decision

- [x] `/admin` 真实可访问
- [x] 普通用户不能进入后台
- [x] Admin API 服务端权限正确
- [x] Dashboard 使用真实数据库
- [x] 用户管理可用
- [x] 会员管理可用
- [x] 待确认付款页面可用
- [x] 全部订单页面可用
- [x] 收款码管理真实可用
- [x] 可以上传二维码
- [x] 一个产品最多一个 ACTIVE
- [x] 管理员可以确认到账
- [x] 用户点击我已付款仍不能开会员
- [x] Admin Confirm 后 Membership 正确
- [x] 人工退款记录可用
- [x] Audit 正常
- [x] 所有金额由 SubscriptionProduct 决定
- [x] 足球前台无回归
- [x] AUTO_EXECUTION OFF

**READY_FOR_QR_CONFIGURATION**

This is not `READY_FOR_MANUAL_PAYMENT_BETA`. The next step is for an administrator to upload and activate the real PRO ¥99 and PRO+ ¥199 Alipay merchant fixed-amount QR codes, then complete production configuration and a real payment smoke test.
