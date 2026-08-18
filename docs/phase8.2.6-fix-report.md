# Phase 8.2.6 Fix Report

## Status

PASS. The full challenge experience was restored and the profile experience was completed without changing the AI model or removing existing features.

## Challenge Restore

- Restored the original full `ChallengePage` instead of the simplified Phase 8.2.5 replacement.
- Restored challenge creation, official daily plan, observation area, current/target asset values, asset curve, target curve, challenge calendar, and personal challenge builder.
- The creation form contains initial capital, target amount, challenge period, risk level, and create action.
- A no-challenge state keeps the challenge creator visible under “暂无进行中的 AI 挑战”.

## Challenge Calendar

- The original calendar remains available.
- Added Day1-Day30 date controls without removing the existing calendar.
- Selecting a day displays its date, localized status, and available asset value.
- The frontend pads missing future backend records so the full configured challenge period remains visible.

## Username and Gender

- Added unique, required `User.username` and `User.gender` with `UNKNOWN`, `MALE`, and `FEMALE` values.
- Existing users were migrated to `AI用户_` plus a five-digit unique suffix.
- New registrations and first-time SMS accounts generate a unique default username automatically.
- Added `GET /api/users/check-username` with authentication-aware uniqueness checking and 2-20 character validation.

## Profile Experience

- Profile view now displays avatar, username, gender, membership, registration date, AI usage statistics, favorites, and follows.
- Editing opens in a modal with 240ms opacity and scale enter/leave transitions.
- Username availability is checked after a 300ms debounce.
- Gender and username save through the real profile API.

## Avatar Upload

- Removed the avatar URL input.
- Added local file selection, preview, and explicit save.
- Supported formats: JPG, PNG, WEBP.
- Maximum file size: 5MB.
- The backend accepts a 6MB JSON request envelope and stores the confirmed image data in the existing avatar field.

## Verification

- Migrations `20260813104500_phase8_2_6_profile_username_gender` and `20260813113000_phase8_2_6_username_unicode_repair`: applied successfully.
- Historical user repair: `AI用户_00007`, gender `UNKNOWN`.
- Registration canary generated `AI用户_10514`; test user removed afterward.
- Username self-check: available; known duplicate check: rejected.
- Gender and PNG Data URL save: PASS; profile restored after canary.
- Challenge creation canary: `CREATED`, 30 days, initial balance curve, 31 target-curve points; canary challenge deleted and membership restored to FREE.
- Backend production build: PASS.
- Frontend production build: PASS; 35 routes generated.

## Restrictions

- AI model and prediction logic unchanged.
- Payment and membership charging unchanged and disabled.
- Existing challenge functionality retained.

## Decision

PASS
