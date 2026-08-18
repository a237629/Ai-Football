# Admin 403 Diagnosis

## Runtime Backend Database

- host: `localhost`
- port: `5432`
- database: `football_lab`
- schema: `public`
- source: `backend/.env`; the backend process has no shell-level `DATABASE_URL`, root `.env` has no `DATABASE_URL`, and Nest `ConfigModule.forRoot()` resolves from the backend working directory.

## Promote CLI Database

- host: `localhost`
- port: `5432`
- database: `football_lab`
- schema: `public`
- source: `backend/.env`; the npm workspace script runs with `backend` as its working directory and Prisma loads the same file.
- sameDatabase: **YES**

## Promoted User

- id: `99`
- phone: `191****3001`
- status: `ACTIVE`
- role: `ADMIN`
- createdAt: `2026-08-13T14:34:15.046Z`
- phone variants: only this exact database record exists; no `+86` or `86` duplicate was found.
- phone normalization: login and `admin:promote` both use exact phone matching. The CLI intentionally accepts only the same 11-digit mainland format as login DTO validation; no fuzzy match occurs.

## Authenticated User

- id: `99`
- phone: `191****3001`
- status: `ACTIVE`
- role: `ADMIN` (database)
- authenticatedUserId source: decoded JWT identity from the current Edge localhost session, then verified through `GET /auth/me/summary` and a database lookup. The token itself was never printed.

## Identity Match

- Promoted User ID: `99`
- Authenticated User ID: `99`
- sameUser: **YES**

## AdminGuard

- databaseRole: `ADMIN`
- isAdmin: `true`
- guardResult: `ALLOW`
- expectedHttpStatus: `200`
- stale JWT verification: PASS. A token issued before promotion still contains `role=USER`, but `JwtStrategy.validate()` reloads user 99 from PostgreSQL and Admin API requests return 200 with database role `ADMIN`.

## Root Cause

The sole primary root cause was a **stale running backend process**. PID 26180 had been running since `2026-08-13 16:24`, before Phase 8.3.2B Admin Console was built and loaded. Both the pre-promotion and post-promotion tokens successfully authenticated, but the live process returned `404` for `/api/admin/session` because it did not contain that route. The Admin layout converted every non-OK response, including this `404`, into a redirect to `/403`, making a missing route look like an authorization failure.

This was not a database mismatch, wrong phone, wrong user, inactive user, phone-normalization issue, failed promotion, stale JWT-role issue, or frontend cached-role decision.

## Fix

修改文件：

- `frontend/src/app/admin/layout.tsx`

修复内容：

- Rebuilt and restarted the backend from the current Phase 8.3.2B build, replacing the stale process.
- Kept JWT identity behavior unchanged: JWT establishes `userId`; `JwtStrategy.validate()` reloads `status` and `role` from the real database on every authenticated request.
- Changed the Admin layout so only a real `403` maps to `/403`. Backend `404`/`5xx` now raises `ADMIN_SESSION_UNAVAILABLE_<status>` instead of falsely claiming that the account is not an administrator.
- No permission checks were removed, no users were promoted by the diagnosis, and no frontend role hardcoding was introduced.

## Verification

- `/admin`: 管理员 **PASS** — server layout's `/api/admin/session` dependency returns 200 for the current user.
- `/admin/payments/qrcodes`: **PASS** — underlying protected Admin QR endpoint returns 200.
- normal user `/admin`: **403 PASS** — real server page request returns `307` to `/403`.
- normal user admin API: **403 PASS** — real request to `/api/admin/session` returns `403`.
- refresh: **PASS** — repeated real `/admin` request returns `200` and the layout uses `cache: "no-store"`.
- relogin: **PASS** — the post-promotion JWT returns `200`; the pre-promotion `role=USER` JWT also returns `200` because the server reloads database role.
- current backend PID: `34168`, listening on port 3001 and connected to `localhost:5432/football_lab`.

## Decision

**FIXED**
