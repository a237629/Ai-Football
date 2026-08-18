# KickLens Production Deployment Architecture

## Runtime topology

```text
Internet
  ├─ https://DOMAIN ──────> host Nginx ──> 127.0.0.1:3000 ──> kicklens-frontend
  │                         └ /uploads/ ──> 127.0.0.1:3001
  └─ https://api.DOMAIN ──> host Nginx ──> 127.0.0.1:3001 ──> kicklens-backend
                                                                  │
                                                                  └─ kicklens-network ──> PostgreSQL
```

- Frontend: Next.js 16 standalone production server, Node.js 22, non-root container user.
- Backend: NestJS 11 compiled JavaScript, Node.js 22, Prisma Client, non-root container user.
- Database: PostgreSQL. Use exactly one source: the `local-db` Compose profile with `/opt/kicklens/data/postgres`, or an external managed PostgreSQL URL. PostgreSQL has no public port mapping.
- Redis: not deployed because the application has no Redis runtime dependency.
- Reverse proxy: host Nginx terminates TLS and proxies only to loopback-bound container ports.
- Domain: `DOMAIN` for the UI and `api.DOMAIN` for the API. The split avoids collisions between existing frontend and backend paths such as `/matches`, `/membership`, and `/admin`.
- TLS: Let's Encrypt certificate containing both names. Cloudflare, if enabled, must use Full (strict), never Flexible.
- Storage: database volume plus `/opt/kicklens/data/uploads` for payment QR assets. Uploads are server data and are never committed or embedded into the image.
- Logs: Docker `json-file`, 10MB × 5 files per container. Nginx uses the host's normal logrotate policy.
- Backups: compressed PostgreSQL logical backup before every migration and daily thereafter, retained for 14 days.

## Network and exposure

Only 22, 80, and 443 should be public. Ports 3000 and 3001 bind to `127.0.0.1`; 5432 is internal-only. The backend trusts one reverse proxy hop so real client IP and HTTPS scheme are derived from Nginx forwarding headers.

## Release flow

Production checks out an immutable signed/approved tag, builds local images, creates and validates a database backup, runs `prisma migrate deploy`, starts containers, and waits for `/health` plus the frontend root. No script writes `.env`, confirms payments, changes Cohort/Membership, or rolls back migrations automatically.
