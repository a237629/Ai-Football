# Production Database Restore SOP

Database restore is always a manual, maintenance-window operation. It is not part of application rollback.

1. Stop new writes and record the current release tag, commit, incident, database target, and selected backup path.
2. Verify the backup without printing credentials: `gzip -t /opt/kicklens/backups/db-YYYYMMDD-HHMMSS.sql.gz`.
3. Create one more backup of the current database. Abort if it fails.
4. Restore into a new temporary database first:
   - Docker PostgreSQL: `gunzip -c BACKUP | docker compose ... exec -T postgres psql -U "$POSTGRES_USER" -d TEMP_DB`.
   - Managed PostgreSQL: `gunzip -c BACKUP | psql "$TEMP_DATABASE_URL"`.
5. Run integrity checks: Prisma migration status, user/order/membership counts, Paid Beta capacity, both production QR mappings, and `/health`.
6. Only after operator approval, switch the backend `DATABASE_URL` to the verified restored database and restart the backend.
7. Run production smoke and record the result. Keep the pre-restore backup.

Never restore over the live database blindly, never paste database credentials into chat or Git, and never run `prisma migrate dev` or `db push` in production.
