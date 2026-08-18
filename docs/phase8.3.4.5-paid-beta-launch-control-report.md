# Phase 8.3.4.5 Report

## Status

PASS — READY_FOR_OPERATOR_PAID_BETA_ENABLE

## Previous Phase

Phase 8.3.4.4: PASS — READY_TO_ENABLE_SMALL_SCALE_PAID_BETA

## Beta Config

enabled: false  
maxUsers: 20  
configSource: `PaidBetaConfigService` / environment with safe default  
productionMaxUsersConfigured: OPERATOR_REQUIRED  
invalidLimitBehavior: startup error log plus safe fallback to 20; never unlimited

`PAID_BETA_MAX_USERS` is not currently present in the production `.env`. Runtime behavior remains safely capped at 20 through the validated default. The operator SOP requires explicitly setting `PAID_BETA_MAX_USERS=20` before a later, separately authorized enable operation.

## Capacity

currentBetaUsers: 0  
maxUsers: 20  
remainingSlots: 20  
isFull: false  
countedCohort: PAID_BETA and ACTIVE users only  
internalTestExcluded: YES

Capacity is calculated by the backend. The Admin dashboard and user management page consume the backend result rather than estimating it in the browser.

## Concurrency

initialCapacity: 19/20  
concurrentAddAttempts: 2  
successfulAdds: 1  
capacityRejectedAdds: 1  
rejectionStatus: 409  
rejectionCode: `PAID_BETA_CAPACITY_REACHED`  
finalCapacity: 20/20  
overAllocation: NO

The cohort update runs in a serializable transaction with bounded retry for database write conflicts. Removing one beta user reduced capacity to 19/20, and a subsequent add restored it to 20/20.

## Cohort Management

adminUserList: PASS  
cohortFilter: PASS  
addConfirmation: PASS  
removeConfirmation: PASS  
membershipStatusVisible: PASS  
cohortAddedAtVisible: PASS  
maskedPhone: PASS  
duplicateRequestIdempotent: PASS

## Cohort Audit

addAudit: PASS — `BETA_COHORT_ADD`  
removeAudit: PASS — `BETA_COHORT_REMOVE`  
auditIncludesTargetUser: YES  
auditIncludesPreviousCohort: YES  
auditIncludesNewCohort: YES  
auditIncludesReason: YES

## Kill Switch

gateOnEligibleUser: PASS  
gateOffBlocksNewOrder: PASS  
gateOffMessage: small-scale beta is not open  
existingPendingOrderPreserved: PASS  
existingMembershipPreserved: PASS  
restartRequiredAfterEnvironmentChange: YES

`PAID_BETA_ENABLED=false` immediately applies after the backend process is restarted with the updated environment. It blocks new paid-beta order creation but does not cancel existing pending orders or revoke active membership.

## Membership Entry UX

gateOffState: PASS — “小规模 Beta 尚未开放”  
gateOnEligibleState: PASS — invited PAID_BETA user may continue  
gateFullState: PASS — capacity-full state is displayed  
normalUserBlocked: PASS  
internalTestIsolationRetained: PASS

## Admin Launch Control

launchStatusEndpoint: PASS  
enabledVisible: PASS  
paymentModeVisible: PASS  
autoPaymentConfirmVisible: PASS  
autoExecutionVisible: PASS  
capacityProgressVisible: PASS  
eightyPercentWarningState: PASS  
fullState: PASS

## Beta Health Snapshot

snapshotDate: 2026-08-18  
registeredToday: 1  
betaUsersToday: 0  
currentBetaUsers: 0  
remainingSlots: 20  
ordersToday: 0  
waitingConfirmation: 0  
confirmedToday: 0  
cancelledFailedToday: 0  
activePRO: 4  
activePROPLUS: 4  
smsRecentSendSuccessObserved: YES  
smsRecentVerifySuccessObserved: YES

These are read-only operational metrics captured after isolated canary fixtures were cleaned up.

## Manual Payment Queue

queueEndpoint: PASS  
maskedPhone: PASS  
orderNumber: PASS  
plan: PASS  
amount: PASS  
submittedAt: PASS  
waitingDuration: PASS

## Confirm UX

confirmationDialog: PASS  
maskedPhoneVisible: PASS  
orderNumberVisible: PASS  
planVisible: PASS  
amountVisible: PASS  
submittedAtVisible: PASS  
exactReceiptWarningVisible: PASS  
confirmButtonLabel: “确认到账并开通”  
realPaymentConfirmedByAutomation: NO

## Authorization

normalUSERAdminAccess: 403  
PROUserAdminAccess: 403  
PROPLUSUserAdminAccess: 403  
adminAccess: PASS

## Production QR

PRO_MONTHLY: ACTIVE — 9900 CNY cents  
PRO_PLUS_MONTHLY: ACTIVE — 19900 CNY cents  
mappingCorrect: PASS  
productionQrMutated: NO

The before/after production QR snapshot was identical.

## Browser

home: PASS  
login: PASS  
adminDashboard: PASS  
adminUsers: PASS  
adminPendingPayments: PASS  
membership375px: PASS  
membership390px: PASS  
matchesToday: PASS  
horizontalOverflow: 0  
blockingConsoleErrors: 0  
hydrationErrors: 0  
visibleNaN: 0  
oldBrandVisible: 0  
fullPhoneVisible: 0  
secretVisible: 0

## Regression

backendProductionBuild: PASS  
frontendProductionBuild: PASS  
phase8.3.3: PASS  
phase8.3.4: PASS  
phase8.3.4.2: PASS  
phase8.3.4.3: PASS  
phase8.3.4.4: PASS  
phase8.3.4.5CapacityCanary: PASS  
phase8.3.4.5BrowserSmoke: PASS

No database schema migration was required.

## Production Safety

realPaidBetaCohortMutated: NO  
realOrdersMutated: NO  
realMembershipMutated: NO  
realPaymentTriggered: NO  
productionQrMutated: NO  
productionSecretsModified: NO  
aiThresholdsModified: NO  
comboChallengeLogicModified: NO  
smsProviderModified: NO

## Operator SOP

document: `docs/paid-beta-operator-sop.md`  
launchProcedure: PASS  
addRemoveProcedure: PASS  
paymentConfirmationProcedure: PASS  
mistakeAndRefundProcedure: PASS  
emergencyShutdownProcedure: PASS  
explicitRestartRequirement: PASS  
automaticEnableProhibited: PASS

## Switches

PAYMENT_MODE=ALIPAY_MANUAL  
PAID_BETA_ENABLED=false  
PAID_BETA_MAX_USERS=20 (effective safe default; explicit production environment entry is OPERATOR_REQUIRED)  
AUTO_PAYMENT_CONFIRM=false  
AUTO_EXECUTION=false  
SMS_PROVIDER=ALIYUN_PNVS

No `.env` value was modified.

## Advisories

- Before any later operator-authorized launch, explicitly add `PAID_BETA_MAX_USERS=20` to the production environment and restart the backend. The current validated runtime fallback is already 20, so omission cannot create an unlimited cohort.
- Historical coverage remains DEGRADED with the accepted local-replay behavior.
- Current-day logo coverage is 27/30 real with three verified fallbacks and `wrongLogoCount=0`.
- A known non-blocking chart-library `<circle r="undefined">` warning may appear; no application or hydration failure was observed.
- The frontend production build reports the existing `metadataBase` localhost fallback advisory.

## Blockers

NONE

## Decision

- [x] Unified Paid Beta config source PASS
- [x] Safe default capacity = 20
- [x] Invalid capacity never becomes unlimited
- [x] Backend-authoritative capacity PASS
- [x] INTERNAL_TEST excluded from capacity
- [x] 19/20 concurrent add canary PASS
- [x] Exactly one concurrent add succeeds
- [x] Capacity overflow returns 409
- [x] Remove and refill capacity PASS
- [x] Cohort add/remove audited
- [x] Admin capacity progress visible
- [x] Admin cohort filter and confirmation PASS
- [x] Kill switch blocks new orders
- [x] Kill switch preserves pending orders
- [x] Kill switch preserves existing membership
- [x] Manual payment queue PASS
- [x] Payment confirmation UX PASS
- [x] Normal users remain Admin 403
- [x] Production QR untouched
- [x] Real cohort/orders/membership untouched
- [x] Browser and mobile smoke PASS
- [x] Operator SOP complete
- [x] Production safety switches remain OFF

Decision: **READY_FOR_OPERATOR_PAID_BETA_ENABLE**.

This means launch controls, the hard cohort cap, kill switch, operator workflow, and isolated verification are ready. It does not enable Paid Beta. Setting `PAID_BETA_ENABLED=true` remains a separate, explicit operator action after configuring the production maximum and following the SOP.
