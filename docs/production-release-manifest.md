# KickLens Production Release Manifest

release: `v0.9.0-beta`  
commit: resolve with `git rev-list -n 1 v0.9.0-beta` after the release tag is created  
releaseStatus: READY_FOR_PRODUCTION_OPERATOR_DEPLOYMENT  
deployedAt: MANUAL_OPERATOR_REQUIRED  
serverRegion: MANUAL_OPERATOR_REQUIRED  
domain: MANUAL_OPERATOR_REQUIRED  
frontendImage: `kicklens-frontend:v0.9.0-beta` (server build required)  
backendImage: `kicklens-backend:v0.9.0-beta` (server build required)  
databaseMigration: local schema UP TO DATE; production `prisma migrate deploy` required after backup  
backupFile: MANUAL_OPERATOR_REQUIRED

## Immutable runtime switches

```text
PAID_BETA_ENABLED=true
PAID_BETA_MAX_USERS=20
PAYMENT_MODE=ALIPAY_MANUAL
AUTO_PAYMENT_CONFIRM=false
AUTO_EXECUTION=false
SMS_PROVIDER=ALIYUN_PNVS
```

## Release contents

- Next.js standalone multi-stage image.
- NestJS/Prisma multi-stage image with production fail-fast environment validation.
- Docker Compose with optional internal PostgreSQL, private networking, health checks, restart policies, persistent storage, and log rotation.
- Host Nginx HTTP bootstrap and HTTPS templates for `DOMAIN` and `api.DOMAIN`.
- Backup-before-migration deployment, rollback, environment validation, secret scan, and production smoke scripts.
- Deployment, restore, architecture, and operator procedures.

The manifest intentionally contains no server secret, database credential, real phone number, verification code, or QR image.
