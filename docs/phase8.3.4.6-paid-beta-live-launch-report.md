# Phase 8.3.4.6 Report

## Status

PASS

## Launch Decision

PAID_BETA_LIVE

Final state: **READY_FOR_SMALL_SCALE_PAID_BETA_LIVE**.

## Previous Phase

Phase 8.3.4.5: `READY_FOR_OPERATOR_PAID_BETA_ENABLE`

## Production Config

- PAYMENT_MODE: `ALIPAY_MANUAL`
- PAID_BETA_ENABLED: `true`
- PAID_BETA_MAX_USERS: `20`
- AUTO_PAYMENT_CONFIRM: `false`
- AUTO_EXECUTION: `false`
- SMS_PROVIDER: `ALIYUN_PNVS`

Only configuration presence and expected values were reported; no secret value was printed.

## Preflight

- config: PASS
- capacity: PASS
- admin: PASS
- productionQR: PASS
- SMS: PASS
- payment: PASS
- regression: PASS

The Phase 8.3.4.5 capacity canary, Phase 8.3.4.4 payment/auth canary, and Phase 8.3.4.3 SMS regression all passed. The canaries used isolated fixtures, cleaned them afterward, sent no real SMS, and did not mutate production QR or real memberships.

## Launch

- envChanged: `OPERATOR_PRESET_BEFORE_THIS_EXECUTION`
- effectiveAllowedChange: `ONLY_PAID_BETA_ENABLED`
- backendRestart: PASS
- backendStartup: PASS
- backendBuild: PASS
- launchStatusEnabled: `true`

At the beginning of this execution, the operator environment already contained `PAID_BETA_ENABLED=true`, and the previously requested backend restart had loaded it. The launch procedure therefore did not rewrite `.env`; it validated the pre-launch canaries with a process-local false override, then performed a clean backend restart with the real enabled configuration.

Startup completed with zero TypeScript errors and without config validation, database initialization, SMS initialization, payment configuration, or unhandled application errors.

## Capacity

- currentUsers: `0`
- maxUsers: `20`
- remainingSlots: `20`
- full: `false`
- backendAuthoritative: YES
- automaticEnrollment: NO
- internalTestExcluded: PASS

The 19/20 isolated concurrency canary again proved that exactly one of two concurrent additions succeeds, the other receives the capacity conflict, and capacity never exceeds 20. Live before/after snapshots both remained `0/20`.

## Gate

- normalUserBlocked: PASS
- normalOrderCreated: NO
- paidBetaUserAllowed: MANUAL_OPERATOR_REQUIRED
- internalTestExcluded: PASS

A live NORMAL fixture received HTTP 403 from the real order creation endpoint and its order count remained unchanged. No real user was automatically added to PAID_BETA. Because the live cohort currently contains zero users, the real PAID_BETA purchase-entry smoke remains an operator action after manually selecting an operator-owned test account.

## Membership UX

- gateEnabled: PASS
- normalInvitationState: PASS
- paidBetaPurchaseEntry: MANUAL_OPERATOR_REQUIRED
- PRO: ¥99 / month
- PROPLUS: ¥199 / month

The NORMAL account saw both purchase buttons disabled while the backend reported the enabled invitation-only gate. No payment action was clicked.

## Payment Safety

- mode: `ALIPAY_MANUAL`
- autoPayment: OFF
- autoConfirm: OFF
- realPaymentTriggeredByAutomation: NO
- realOrderConfirmedByAutomation: NO
- realMembershipChangedByAutomation: NO

## Production QR

- PRO_MONTHLY: ACTIVE, 9900 CNY cents
- PRO_PLUS_MONTHLY: ACTIVE, 19900 CNY cents
- mappingCorrect: PASS
- mutated: NO

Each product had exactly one ACTIVE non-test QR with the backend-authoritative amount.

## Admin

- launchControl: PASS
- capacity: PASS
- cohort: PASS
- manualPaymentQueue: PASS
- betaHealth: PASS
- smsHealth: PASS
- nonAdminAuthorization: HTTP 403 PASS

## Browser

- home: PASS (HTTP 200)
- login: PASS (HTTP 200)
- matches: PASS (HTTP 200)
- analysis: PASS (HTTP 200)
- featured: PASS (HTTP 200)
- combos: PASS (HTTP 200)
- challenge: PASS (HTTP 200)
- membership: PASS (HTTP 200)
- profile: PASS (HTTP 200)
- admin: PASS (HTTP 200)
- blockingErrors: 0
- hydrationErrors: 0
- NaN: 0
- favicon404: 0
- oldBrandVisible: 0
- fullPhoneVisible: 0
- secretVisible: 0

## Production Safety

- realPaymentTriggeredByAutomation: NO
- realOrderConfirmedByAutomation: NO
- realMembershipChangedByAutomation: NO
- realPaidBetaCohortChangedByAutomation: NO
- productionQrModified: NO
- aiThresholdModified: NO
- decisionTierModified: NO
- comboChallengeLogicModified: NO
- historicalFormModified: NO
- oddsModified: NO
- smsConfigurationModified: NO
- autoExecution: OFF

## Kill Switch

- documented: YES
- restartRequired: YES
- rollbackAvailable: YES

Emergency rollback remains: set only `PAID_BETA_ENABLED=false`, restart the backend, verify `enabled=false`, and verify new orders are blocked while existing memberships and pending orders remain preserved. The kill-switch behavior was validated by the isolated Phase 8.3.4.5 canary; it was not activated during a healthy launch.

## Health Snapshot

Captured after the final live smoke on 2026-08-18:

- registeredToday: `1`
- currentBetaUsers: `0`
- remainingSlots: `20`
- ordersToday: `0`
- waitingConfirmation: `0`
- confirmedToday: `0`
- cancelledFailedToday: `0`
- activePRO: `4`
- activePROPLUS: `4`
- smsHealth: `ALIYUN_PNVS / REAL`, recent SEND_SUCCESS and VERIFY_SUCCESS observed
- isolatedFixtureUsersRemaining: `0`

## Fixes Applied During Launch Smoke

1. Profile summary responses now mask phone numbers before display, resolving the full-phone browser smoke failure.
2. Commercial analytics treats a concurrent duplicate `dedupeKey` insert as the same idempotent event, resolving a development-mode double-effect HTTP 500 without changing payment or membership behavior.
3. Added the reusable Phase 8.3.4.6 live launch smoke script covering launch status, Gate, capacity, authorization, QR mapping, browser routes, data exposure, and production-safety assertions.

## Advisories

- `PAID_BETA_ENABLED=true` was already present before this procedure began, so the false-to-true operator edit could not be observed retrospectively. All required false-state canaries and enabled-state live checks were rerun successfully.
- No real PAID_BETA user exists yet. An operator-owned test user must be manually changed from NORMAL to PAID_BETA before validating the real purchase entry; actual payment is not required.
- Next.js development mode may emit a non-blocking Performance measurement warning for the Home route. No application, request, render, or hydration failure remained after fixes.
- The frontend production build retains the existing non-blocking `metadataBase` localhost fallback advisory.

## Blockers

NONE

## Decision Checklist

- [x] PAID_BETA_MAX_USERS=20 explicitly configured
- [x] Preflight PASS
- [x] PAID_BETA_ENABLED=true
- [x] Backend restart PASS
- [x] Launch Status enabled=true
- [x] Capacity maxUsers=20 and currentUsers<=20
- [x] NORMAL user purchase Gate blocked
- [x] No automatic Cohort enrollment
- [x] INTERNAL_TEST excluded from capacity
- [x] Admin Launch Dashboard healthy
- [x] Production QR mapping correct
- [x] PRO ¥99 and PRO+ ¥199 authoritative prices correct
- [x] ALIPAY_MANUAL and AUTO_PAYMENT_CONFIRM=false
- [x] SMS_PROVIDER=ALIYUN_PNVS with no SMS regression
- [x] Membership, payment, football pages, and Admin authorization smoke passed
- [x] Automation triggered no payment and confirmed no real order
- [x] Production QR remained unchanged
- [x] AUTO_EXECUTION=false
- [x] Kill Switch documented and available
- [x] Blockers = NONE

Decision: **PAID_BETA_LIVE**.
