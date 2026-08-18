# Phase 8.3.4.4 Report

## Status

PASS — READY_TO_ENABLE_SMALL_SCALE_PAID_BETA

## Previous Phase

Phase 8.3.4.3:

PASS — READY_FOR_REAL_SMS_AND_PAID_BETA

## Auth Closure

existingSmsLogin: PASS (Phase 8.3.4.3 operator-confirmed real SMS smoke)  
sessionRefresh: PASS (operator-confirmed real-user refresh and protected-route smoke)  
logout: PASS (operator-confirmed session cleanup)  
relogin: PASS (operator-confirmed new real SMS and successful login)  
newUserRegistration: PASS (operator-confirmed real new-phone SMS registration)  
duplicatePhoneProtection: PASS (sequential and concurrent requests; one User only)  
smsReplayProtection: PASS (successful code is consumed; replay rejected)

The operator completed all real-SMS steps manually. Automation did not send a real SMS.

## Registration

realNewPhoneRegistration: PASS  
newUserCreated: PASS (operator-confirmed real registration; isolated automated fixture also passed and was removed)  
defaultPlan: FREE  
expected:

FREE

userCreatedBeforeSmsPass:

NO

invalidPhone: BLOCKED  
invalidCode: BLOCKED; no User created  
expiredCodeSimulation: BLOCKED; no User created  
successfulCodeReplay: BLOCKED  
concurrentRegistration: PASS; database phone uniqueness leaves one User

## Membership Model

plans: FREE, PRO_MONTHLY, PRO_PLUS_MONTHLY  
FREE: effective free entitlement, no active paid subscription required  
PRO_MONTHLY: CNY 99/month  
PRO_PLUS_MONTHLY: CNY 199/month  
entitlementService: `EntitlementService` is the backend source of truth; it resolves active Subscription, then Membership, then non-expired User projection, otherwise FREE  
expiresAtHandling: active records require an end time later than now  
expiredUserFallback: PASS — FREE

No second membership system was introduced. Payment confirmation rebuilds the existing membership projection and invalidates the entitlement cache.

## Entitlement Matrix

| featureKey | FREE | PRO | PRO_PLUS |
|---|:---:|:---:|:---:|
| BASIC_MATCH_VIEW | YES | YES | YES |
| BASIC_ODDS_VIEW | YES | YES | YES |
| AI_BASIC_ANALYSIS | YES | YES | YES |
| LIMITED_AI_ANALYSIS | YES | YES | YES |
| LIMITED_AI_REVIEW | YES | YES | YES |
| AI_DEEP_ANALYSIS | NO | YES | YES |
| UNLIMITED_AI_ANALYSIS | NO | YES | YES |
| AI_PICKS_FULL | NO | YES | YES |
| AI_REVIEW_FULL | NO | YES | YES |
| ADVANCED_ODDS_TREND | NO | YES | YES |
| ADVANCED_HISTORY | NO | YES | YES |
| FULL_TEAM_COMPARISON | NO | YES | YES |
| FULL_OBSERVATION_VIEW | NO | YES | YES |
| AI_CHALLENGE | NO | NO | YES |
| PERSONAL_CHALLENGE | NO | NO | YES |
| ADVANCED_COMBO | NO | NO | YES |
| STRATEGY_REVIEW | NO | NO | YES |
| EXPERIMENT_HISTORY | NO | NO | YES |
| ADVANCED_RISK_METRICS | NO | NO | YES |
| ADVANCED_HISTORICAL_METRICS | NO | NO | YES |
| FULL_OBSERVATION_POOL | NO | NO | YES |
| CHALLENGE_ASSET_CURVE | NO | NO | YES |

The matrix above is generated from the existing `PLAN_ENTITLEMENTS` hierarchy, not inferred from product copy.

## Payment

mode:

ALIPAY_MANUAL

autoPayment:

OFF

autoConfirm:

OFF

The tested flow is create order → user submits payment declaration → Admin confirms → membership becomes effective. No Alipay Open API, callback, payment automation, or real transfer was invoked.

## Plans

PRO_MONTHLY:

9900 CNY cents

PRO_PLUS_MONTHLY:

19900 CNY cents

Backend product records are authoritative. Manual checkout accepts only the product code; yearly products remain unavailable in this flow.

## Production QR

PRO:

ACTIVE

PRO_PLUS:

ACTIVE

mappingCorrect: PASS — PRO_MONTHLY/9900 and PRO_PLUS_MONTHLY/19900  
productionQrMutated:

MUST_BE_NO — PASS (before/after production QR snapshot identical)

Only isolated `isTest=true` QR fixtures were created and then removed.

## Order State

states: CREATED, PENDING_PAYMENT, WAITING_MANUAL_CONFIRMATION, PAID, CANCELLED, EXPIRED, FAILED, REFUND_PENDING, REFUNDED  
validTransitions: enforced by the shared `OrderStateMachine` with optimistic version checks  
invalidTransitionsBlocked: PASS  
rejectionSemantic: controlled `CANCELLED` / payment-not-found flow; no separate REJECTED database state

## Amount Security

clientAmountTrusted:

MUST_BE_NO — PASS

PROExpectedAmount:

9900

PROPLUSExpectedAmount:

19900

tamperBlocked: PASS — Admin confirm revalidates product, monthly billing period, amount, and currency before grant

## Ownership

crossUserOrderRead:

BLOCKED

crossUserPaymentSubmit:

BLOCKED

Both paths return an order-not-found response to a non-owner.

## Admin Payment

normalUserConfirm:

403

adminConfirm: PASS  
confirmTransactional: YES — serializable database transaction  
confirmedByAudit: YES  
preconditions: order exists, valid monthly product, authoritative amount/currency, confirmable state, no blocking payment issue, no previous effective confirmation

## Idempotency

duplicateConfirm:

IDEMPOTENT

duplicateMembershipGrant:

MUST_BE_NO — PASS

concurrentConfirmSafe: PASS — one confirmation record and one active subscription grant

## Membership Activation

confirmedOrderActivatesMembership: PASS  
planCorrect: PASS for PRO and PRO_PLUS  
effectiveImmediately: PASS through backend entitlement source-of-truth  
refreshRequired: no backend/service restart; the next entitlement request observes the new plan  
tokenRefreshBehavior: JWT contains identity/role, not membership plan, so a stale plan claim cannot delay activation

Activation starts at Admin confirmation time. `confirmedAt`, subscription start/current-period start, and projected membership dates are created in the same transaction.

## Expiry

expiredMembershipFallsBackFree:

PASS

## Beta Gate

productionPaidBetaEnabled:

false

gateOff: PASS  
gateOnIsolatedCanary: PASS  
productionRestoredFalse:

MUST_BE_YES — PASS (the production environment was never changed)

## Cohort

NORMAL: purchase remains blocked  
PAID_BETA: allowed only when the isolated gate-on configuration is used  
INTERNAL_TEST: permitted to exercise isolated test orders and `isTest=true` QR resources

The test account/order fixtures were clearly dedicated to Phase 8.3.4.4 and removed after the canary. They were excluded from production QR and real-payment paths.

## Admin

userList: PASS  
maskedPhone: PASS (`138****0002` format)  
orderList: PASS  
confirm: PASS  
reject: PASS through controlled cancel/payment-not-found handling  
membership: PASS  
cohort: PASS with audited cohort change API  
smsHealth: PASS  
audit: PASS for confirm, cancel/rejection semantic, refund, and cohort changes

Admin session, user, membership, order, refund, and audit DTOs now mask phone numbers. Secrets and verification codes are not returned.

## Browser

home: PASS — HTTP 200  
login: PASS — HTTP 200  
register: PASS — shared auth page toggles to the complete registration form  
matches: PASS — HTTP 200; authenticated session persistence operator-confirmed  
analysis: PASS — HTTP 200  
featured: PASS — HTTP 200  
combos: PASS — HTTP 200  
challenge: PASS — HTTP 200  
membership: PASS — HTTP 200  
profile: PASS — HTTP 200; protected-route session smoke operator-confirmed  
admin: PASS — HTTP 200 login gate for anonymous browser; backend USER-role Admin guard = 403  
blockingConsoleErrors: 0 (expected unauthenticated 401/403 and known non-blocking chart-library warning excluded)  
hydrationErrors: 0  
NaN: 0 visible  
favicon404: 0; `/icon.svg` HTTP 200  
oldBrandVisible: 0

## SMS Regression

provider:

ALIYUN_PNVS

mode:

REAL

codeLength: 6  
productionMockBlocked: YES  
debugCodeReturned:

NO

accessKeyFrontend:

NO

Phase 8.3.4.3 provider/config/localization canary remains PASS. Automation made no real SMS send.

## Football Regression

matches: PASS  
JC_BD: PASS  
odds: PASS  
historical: PASS with existing DEGRADED local-replay advisory  
AI: PASS; formal thresholds unchanged  
featured: PASS (current day scanned 6, displayed 3)  
combo: PASS; zero plans is valid when no candidate meets existing qualification thresholds  
challenge: PASS; no plan is generated without a qualifying combo  
logo: PASS (current day 27/30 REAL, 3 verified fallbacks, wrongLogoCount=0; previous 69/72 snapshot remains a prior-date result)

Regression canaries were corrected to use the current business day's canonical match count instead of hard-coded historical counts. No AI, Combo, Challenge, identity, odds, or historical thresholds were changed.

## Payment Regression

phase8.3.3: PASS  
phase8.3.4: PASS  
phase8.3.4.2: PASS  
phase8.3.4.3: PASS

Backend production build: PASS  
Frontend production build: PASS  
Phase 8.3.4.4 payment/auth/entitlement canary: PASS  
Phase 8.3.4.4 Chrome smoke: PASS

## Production Safety

realQrProtected: PASS  
realOrdersMutatedByAutomation:

MUST_BE_NO — PASS

realMembershipMutatedByAutomation:

MUST_BE_NO — PASS

realPaymentTriggered:

MUST_BE_NO — PASS

## Switches

PAYMENT_MODE=ALIPAY_MANUAL  
PAID_BETA_ENABLED=false  
AUTO_PAYMENT_CONFIRM=false  
AUTO_EXECUTION=false  
SMS_PROVIDER=ALIYUN_PNVS

No `.env` value was modified. Required runtime categories report as configured without exposing values: database, SMS provider/credentials/sign/template, payment mode, beta switch, auto-confirm switch, auto-execution switch, JWT secret, and frontend app origins. Admin authorization is backed by User role plus JWT/AdminGuard.

## Advisories

- Historical coverage remains DEGRADED and local replay continues; this is the accepted non-blocking advisory.
- Three current-day team logo slots remain verified fallbacks; wrongLogoCount remains zero.
- Small paid-beta cohort cap is NOT_IMPLEMENTED; the Admin dashboard recommendation remains advisory (10–50) rather than an enforced quota.
- Order rejection uses the existing controlled cancellation/payment-not-found semantics rather than a separate REJECTED state.
- The browser exposes a known non-blocking chart-library `<circle r="undefined">` console warning; no hydration or application crash was observed.

## Blockers

NONE

## Decision

- [x] Existing SMS Login PASS (operator-confirmed in Phase 8.3.4.3)
- [x] Session Refresh PASS
- [x] Logout PASS
- [x] Relogin PASS
- [x] Real new-phone registration PASS
- [x] New user defaults to FREE
- [x] Controlled registration security PASS
- [x] Duplicate phone protection PASS
- [x] SMS replay protection PASS
- [x] FREE / PRO / PRO+ entitlement PASS
- [x] PRO 9900 Backend authoritative
- [x] PRO+ 19900 Backend authoritative
- [x] Amount tamper blocked
- [x] Cross-user order access blocked
- [x] Production QR mapping correct
- [x] Production QR untouched
- [x] Normal User Admin Confirm = 403
- [x] Admin Confirm transactional
- [x] Admin Confirm audited
- [x] Duplicate Confirm idempotent
- [x] Concurrent Confirm safe
- [x] Membership effective immediately
- [x] Expired membership falls back FREE
- [x] Paid Beta Gate OFF PASS
- [x] Isolated Gate ON Canary PASS
- [x] Payment regression PASS
- [x] SMS regression PASS
- [x] Football regression PASS
- [x] Production safety PASS

Decision: **READY_TO_ENABLE_SMALL_SCALE_PAID_BETA**.

This means the technical and operator acceptance gates are satisfied. It does not enable Paid Beta automatically. Changing `PAID_BETA_ENABLED=true` remains a separate, explicit operator decision.
