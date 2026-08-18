# KickLens Production Deployment SOP

## First deployment

1. Provision an overseas Linux server with Docker Engine/Compose v2, Nginx, Certbot, Git, curl, gzip, and at least 20% free disk. Open only 22/80/443; keep database ports private.
2. Create `/opt/kicklens/{app,env,backups,logs,data/postgres,data/uploads}` with restrictive ownership. Clone the GitHub repository into `/opt/kicklens/app` using a read-only deploy key.
3. Copy the two example environment files to `/opt/kicklens/env/compose.env` and `/opt/kicklens/env/backend.env`. Replace placeholders locally on the server; do not paste secrets into chat. Run `scripts/validate-production-env.sh`.
4. Securely migrate the existing PostgreSQL data and the ignored `backend/public/uploads/payment-qrcodes` files. Verify database counts and QR file paths before opening traffic.
5. Set DNS A records for `DOMAIN` and `api.DOMAIN` to the server IP. If using Cloudflare, start DNS Only.
6. Create the ACME webroot with `sudo mkdir -p /var/www/certbot`, then install bootstrap Nginx: `DOMAIN=... scripts/install-nginx-site.sh bootstrap`. Obtain one certificate: `sudo certbot certonly --webroot -w /var/www/certbot -d DOMAIN -d api.DOMAIN`.
7. Install HTTPS Nginx: `DOMAIN=... scripts/install-nginx-site.sh https`. Confirm HTTP redirects and TLS before enabling HSTS permanently.
8. Deploy the fixed tag: `DATABASE_MODE=docker scripts/deploy-production.sh v0.9.0-beta` (or `DATABASE_MODE=external`). The script aborts on a dirty checkout, low disk, missing env, backup failure, migration failure, or health failure.
9. Run `DOMAIN=... scripts/smoke-production.sh`, then perform the manual real SMS, Beta gate, and authenticated Admin checks.

## Normal release

- Create and approve a new immutable tag. On the server run `scripts/deploy-production.sh TAG`.
- Never deploy `main latest`, force-move a tag, or run `prisma migrate dev`/`db push`.

## Operations

- Logs: `docker compose --env-file /opt/kicklens/env/compose.env -f docker-compose.production.yml logs --since 30m backend frontend`.
- Restart: `docker compose ... restart backend frontend`; confirm `/health` afterward.
- Disk: `df -h` and `docker system df`; deployment aborts below 20% free.
- Daily backup: schedule `DATABASE_MODE=... /opt/kicklens/app/scripts/backup-production-db.sh` with systemd timer or cron. Retention defaults to 14 days.
- SSL renewal: use the Certbot system timer, then `sudo nginx -t && sudo systemctl reload nginx`. Test with `sudo certbot renew --dry-run`.

## Rollback and kill switch

- Application rollback: `scripts/rollback-production.sh PREVIOUS_RELEASE_TAG`. It rebuilds code only and does not reverse database migrations.
- Purchase-related emergency: manually set `PAID_BETA_ENABLED=false` in the server backend env, restart only the backend, and verify launch status is DISABLED. Existing memberships and pending orders remain intact.
- Database restore follows `docs/database-restore-sop.md` and always requires explicit operator approval.

## Manual production smoke

- Real SMS: operator requests one code, confirms receipt, verifies, logs in, and confirms session refresh. Automation must not send it.
- Gate: NORMAL purchase entry blocked; existing PAID_BETA entry allowed; capacity comes from backend and remains ≤20.
- Payment: visually verify PRO ¥99, PRO+ ¥199, production QR mappings ACTIVE, mode ALIPAY_MANUAL, auto-confirm OFF. Do not scan/pay.
- Admin: Dashboard, Users, Orders, Pending Payment, Membership, Beta Operations, Incidents, Feedback, and SMS Health.
