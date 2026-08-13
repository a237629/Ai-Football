# Phase 8.3.1 Commercial Plan Report

## Status

PASS — Sandbox commercial foundation ready. Real payment remains disabled.

## Products

- FREE = ¥0 (`0`, CNY)
- PRO_MONTHLY = ¥99 (`9900`, CNY, MONTH)
- PRO_YEARLY = ¥999 (`99900`, CNY, YEAR)
- PRO_PLUS_MONTHLY = ¥199 (`19900`, CNY, MONTH)
- PRO_PLUS_YEARLY = ¥2099 (`209900`, CNY, YEAR)

`SubscriptionProduct` is the authoritative price source. The frontend receives monthly/yearly prices and savings from the backend. Backend-calculated annual savings:

- PRO: ¥189
- PRO+: ¥289

## Plan Projection

- FREE → PRO: PASS
- FREE → PRO_PLUS: PASS
- PRO → PRO_PLUS: PASS

PRO → PRO+ immediately replaces the active PRO sandbox subscription. The upgrade audit stores `previousPlan`, `newPlan`, and `upgradeAt`. No real cash refund, proration, or credit policy was invented.

Projection priority: `PRO_PLUS > PRO > FREE`.

## Entitlements

### FREE

`BASIC_MATCH_VIEW`, `BASIC_ODDS_VIEW`, `AI_BASIC_ANALYSIS`, `LIMITED_AI_ANALYSIS`, `LIMITED_AI_REVIEW`

### PRO

All FREE entitlements plus `AI_DEEP_ANALYSIS`, `UNLIMITED_AI_ANALYSIS`, `AI_PICKS_FULL`, `AI_REVIEW_FULL`, `ADVANCED_ODDS_TREND`, `ADVANCED_HISTORY`, `FULL_TEAM_COMPARISON`, `FULL_OBSERVATION_VIEW`.

### PRO_PLUS

All PRO entitlements plus `AI_CHALLENGE`, `PERSONAL_CHALLENGE`, `ADVANCED_COMBO`, `STRATEGY_REVIEW`, `EXPERIMENT_HISTORY`, `ADVANCED_RISK_METRICS`, `ADVANCED_HISTORICAL_METRICS`, `FULL_OBSERVATION_POOL`, `CHALLENGE_ASSET_CURVE`.

Permission checks now delegate to `EntitlementService`; PRO+ is no longer downgraded by the legacy two-plan service.

## Quota

- FREE: deep analysis 3/business day; review 1/business day.
- PRO: unlimited analysis and review.
- PRO+: unlimited analysis and review, plus advanced laboratory entitlements.

Membership does not change FORMAL/OBSERVATION model thresholds and does not guarantee formal picks.

## Sandbox Payment

- Order states: PENDING → PAID.
- Payment events use a unique event ID for idempotency.
- Duplicate payment callback: PASS.
- Client amount tamper request `{ amount: 1 }`: ignored.
- PRO actual order amount: 9900.
- PRO+ actual order amount: 19900.
- Real payment: OFF.

## Membership Center

- Three plan cards: 免费版 / PRO / PRO+.
- Unified month/year segmented control.
- PRO positioned as professional analysis; PRO+ as decision laboratory.
- Annual savings come from backend response.
- Browser verification: monthly and annual prices, positioning, savings, and forbidden marketing copy all PASS.

## Regression

- Backend build: PASS.
- Frontend build: PASS.
- Sandbox Canary A/B/C: PASS.
- Amount security: PASS.
- Payment idempotency: PASS.
- AI model, Historical Form, Risk, Combo thresholds: unchanged.
- AUTO_EXECUTION: OFF.

## Decision

PASS
