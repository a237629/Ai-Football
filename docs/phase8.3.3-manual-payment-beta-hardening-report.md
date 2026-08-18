# Phase 8.3.3 Manual Payment Beta Hardening Report

Date: 2026-08-14 (Asia/Shanghai)

## Decision

**READY_FOR_SMALL_SCALE_PAID_BETA**

The implementation is ready for a controlled cohort of 10–50 `PAID_BETA` users. The runtime kill switch remains deliberately closed (`PAID_BETA_ENABLED=false`), so no normal or paid-beta user can create a real payment order until an operator explicitly enables it. `INTERNAL_TEST` and administrators remain able to use test QR codes only.

Before opening the cohort, assign selected users to `PAID_BETA`, verify the two real QR images in Admin, then set `PAID_BETA_ENABLED=true` and restart the backend. Do not enable any automatic payment or execution flag.

## Delivered controls

- Added `User.cohort`: `NORMAL`, `PAID_BETA`, `INTERNAL_TEST`.
- Added `PaymentQrCode.isTest`; real and test QR codes have independent single-ACTIVE invariants.
- Added `CommercialAnalyticsEvent` with idempotent dedupe keys and a default production-only funnel.
- Beta gate is backend authoritative. With the default closed switch, `NORMAL` and `PAID_BETA` are denied; internal tests use `isTest=true` QR codes.
- Payment health requires exactly one ACTIVE fixed-amount QR for each environment/product.
- Unexpired `PENDING_PAYMENT` orders are reused. Expired PENDING orders transition to `EXPIRED` after 30 minutes and may be replaced.
- `WAITING_MANUAL_CONFIRMATION` orders are reused, preventing duplicate order creation and repeat-payment prompts.
- A user payment declaration never grants membership. Only the protected Admin confirmation transition can grant or renew entitlement.
- An open `AMOUNT_MISMATCH` or `DUPLICATE_PAYMENT` issue blocks confirmation.
- Refund reasons are allow-listed; cancellation and refund actions retain audit records and commercial events.
- Waiting status is derived as `WAITING`, `WAITING_LONG` (>30m), `URGENT_2H`, or `OVERDUE_24H`.
- Admin provides waiting filters, age highlighting, pending badges, new-pending toast, review counts, issue marking, authoritative confirmation details, Cohort management, payment health, revenue/refund cards, SLA P50/P90, and funnel metrics.
- User payment UX shows order number, server price, state, expiry, polling, manual refresh, success navigation, and explicit no-repeat-payment guidance.
- Membership purchase buttons use authenticated backend Beta eligibility and display `内测中` when gated.

## Analytics and operating metrics

Captured idempotently:

- `MEMBERSHIP_PAGE_VIEW`
- `UPGRADE_CLICK`
- `ORDER_CREATED`
- `PAYMENT_PAGE_VIEW`
- `MANUAL_PAYMENT_SUBMITTED`
- `PAYMENT_CONFIRMED`
- `PAYMENT_CANCELLED`
- `PAYMENT_EXPIRED`
- `REFUND_CONFIRMED`
- `RENEWAL_CONFIRMED`

The Admin dashboard defaults to excluding `INTERNAL_TEST` and reports gross/net confirmed revenue, refunds and refund rate, waiting-age buckets, payment health, Beta cohort size, confirmation SLA, and the commercial funnel. Test data is only included through an explicit `includeTest=true` query.

## Security posture

Verified runtime flags:

```text
PAYMENT_MODE=ALIPAY_MANUAL
PAID_BETA_ENABLED=false
AUTO_EXECUTION=false
PAYMENT_API_ENABLED=false
AUTO_PAYMENT_CONFIRM=false
ALIPAY_OPEN_API=false
WECHAT_PAY_ENABLED=false
ALIPAY_ENABLED=false
STRIPE_ENABLED=false
```

There is no Alipay Open API integration, automatic balance lookup, webhook authorization, automatic refund, automatic payment confirmation, or automatic trading/execution path.

## Verification evidence

- Prisma migration `20260814010000_phase8_3_3_beta_hardening` applied successfully.
- Backend production build: PASS.
- Frontend Next.js production build (45 routes): PASS.
- `npm run test:phase8.3.3`: PASS for canaries A–J:
  - A Beta gate
  - B test QR single ACTIVE
  - C PENDING reuse
  - D PENDING expiry/replacement
  - E WAITING reuse
  - F no early entitlement
  - G amount mismatch blocks confirmation
  - H confirmation concurrency/idempotency
  - I safe cancellation
  - J analytics plus production QR snapshot protection
- Real QR health after the canary:
  - `PRO_MONTHLY`: QR id 24, ¥99.00, ACTIVE, `isTest=false`
  - `PRO_PLUS_MONTHLY`: QR id 23, ¥199.00, ACTIVE, `isTest=false`
- Production QR rows were unchanged byte-for-byte across the A–J canary.
- Restarted backend and verified `GET /api/subscription-products` returns HTTP 200.

## Rollout and rollback

Rollout:

1. Keep cohort between 10 and 50 users using Admin → Users → Cohort.
2. Confirm payment health is `HEALTHY` and both real QR codes show the expected fixed amount.
3. Set `PAID_BETA_ENABLED=true`; restart backend.
4. Watch pending >30m, >2h, >24h, confirmation P90, refund rate, and payment funnel daily.
5. Every confirmation must be matched manually in the Alipay merchant ledger before clicking `确认到账`.

Rollback:

1. Set `PAID_BETA_ENABLED=false`; restart backend. Existing WAITING orders remain visible for safe manual resolution.
2. Do not disable or delete QR history referenced by existing orders; set the affected production QR to STANDBY/INACTIVE only through Admin.
3. Never enable Sandbox pay, automatic confirmation, Open API, or execution flags as a rollback shortcut.

