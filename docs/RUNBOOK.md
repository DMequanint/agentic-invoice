# Operations runbook

This document covers building, deploying, observing, backing up, and recovering
the agentic-invoice prototype in a production-like environment. It does not
replace the legal, tax, and security review described in the technical
specification.

## Service topology

| Process  | Entry point                           | Responsibility                                                                  |
| -------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| `web`    | `pnpm --filter @invoice/web start`    | Next.js UI and `/api/v1` REST API, Better Auth                                  |
| `worker` | `pnpm --filter @invoice/worker start` | Polls the job queue, parses/validates documents, creates cases and audit events |

Both processes share one SQLite database (`INVOICE_DB_PATH`) and one object
store directory (`INVOICE_OBJECT_STORE_PATH`) when the local storage backend is
used. Run exactly one `web` instance and one `worker` instance per data volume;
SQLite and the in-memory rate limiter are not designed for horizontal scaling.
For multi-replica deployments, schedule the PostgreSQL/S3 path first (see
`packages/data` and `S3ObjectStore` in `packages/infra/src/object-store.ts`).

## Postgres and Inngest deployment path

- Inngest: set `INNGEST_ENABLED=true`, `INNGEST_EVENT_KEY`, and
  `INNGEST_SIGNING_KEY`, then register `/api/inngest` in the Inngest dashboard.
  Uploads emit `invoice/document.uploaded` deduplicated by job id; `/api/ready`
  reports `inngestEnabled`. When Inngest is enabled, do not also run the polling
  worker unless you accept redundant consumption (job claims are atomic, so it
  is safe but unnecessary).
- Postgres: the cloud schema lives in `packages/data/prisma/schema.prisma`, and
  the migrations are in `packages/data/prisma/migrations`. Provision the
  database with `DATABASE_URL` set, then run `pnpm db:deploy`. The migrations
  are applied to a real Postgres engine (PGlite) by
  `packages/data/src/migrations.test.ts`, which also checks table and
  subsidiary-column parity with the runtime schema.
- Verification: `packages/data/src/postgres.test.ts` runs the migrated
  schema through the real Prisma client against Postgres (PGlite exposed over
  the wire protocol), and contract-tests the ported async repositories
  (`PostgresAuditRepository`, `PostgresIdempotencyRepository`) against their
  SQLite counterparts.
- Current limitation: the service layer still persists domain data to SQLite.
  The port is deliberately incremental: 30 of 32 repositories remain, and the
  service layer (225 repository call sites, 43 transaction boundaries) must
  become async-aware with per-backend transaction semantics before multi-replica
  web/worker deployments are supported. Do not put production traffic on
  Postgres until that port lands.

## Required configuration

Startup validation (`packages/infra/src/env.ts`) fails fast on invalid
configuration in production.

| Variable                                                                            | Required    | Notes                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                                                                | yes         | ≥ 32 random characters, not the example placeholder. Rotating it invalidates all sessions.                                                                                                                                                                                                                                         |
| `BETTER_AUTH_URL`                                                                   | yes         | Public origin, `https://...` outside localhost in production.                                                                                                                                                                                                                                                                      |
| `BETTER_AUTH_TRUSTED_ORIGINS`                                                       | no          | Comma-separated extra origins (wildcards like `https://*.example.com` allowed).                                                                                                                                                                                                                                                    |
| `INVOICE_DB_PATH`                                                                   | recommended | SQLite file path; mount it on a persistent volume (`/data/...` in the container image).                                                                                                                                                                                                                                            |
| `INVOICE_OBJECT_STORE_PATH`                                                         | recommended | Original-document storage root on the same persistent volume.                                                                                                                                                                                                                                                                      |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | no          | Validated as a group when any is set.                                                                                                                                                                                                                                                                                              |
| `FIELD_ENCRYPTION_KEY`                                                              | no          | 32 base64-encoded bytes (`openssl rand -base64 32`). Encrypts supplier IBAN/BIC and trusted-contact values at rest. Backfill existing rows with `pnpm encrypt-fields`. Rotation: set `FIELD_ENCRYPTION_KEYS` to `new,old`, run `pnpm rotate-fields`, then drop the old key. Losing every key makes encrypted fields unrecoverable. |
| `METRICS_TOKEN`                                                                     | no          | ≥ 16 characters. When unset, `/api/metrics` returns 404.                                                                                                                                                                                                                                                                           |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` / `RATE_LIMIT_ANON_MAX`                   | no          | Defaults 60000 ms, 120 requests per principal, 300 per client IP.                                                                                                                                                                                                                                                                  |
| `WORKER_METRICS_PORT`                                                               | no          | Worker ops server port, default 9464. Set to 0 to disable.                                                                                                                                                                                                                                                                         |
| `SUPPLIER_DIRECTORY_URL` / `SUPPLIER_DIRECTORY_TOKEN`                               | no          | External supplier directory adapter; token required with URL.                                                                                                                                                                                                                                                                      |
| `INNGEST_ENABLED`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`                       | no          | When enabled outside `INNGEST_DEV=1`, both keys are required.                                                                                                                                                                                                                                                                      |

Secrets belong in the deployment secret store, never in the image or the
repository.

## Build and run

Container image (web and worker share one image):

```bash
docker build -t agentic-invoice:latest .
```

Docker Compose:

```bash
export BETTER_AUTH_SECRET="$(openssl rand -base64 48)"
export BETTER_AUTH_URL="https://invoice.example.com"
export METRICS_TOKEN="$(openssl rand -hex 24)"
docker compose up -d --build
docker compose logs -f web worker
```

Manual (development or bare-metal):

```bash
pnpm install
pnpm build
pnpm --filter @invoice/web start   # terminal 1
pnpm --filter @invoice/worker start # terminal 2
```

The first start creates the SQLite schema and applies pending migrations
automatically.

## Health and observability

| Endpoint                     | Auth                                   | Purpose                                                                                                                                                   |
| ---------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`            | none                                   | Liveness: process responds. Never fails on dependencies.                                                                                                  |
| `GET /api/ready`             | none                                   | Readiness: DB ping, required tables, object-store writability, `schemaVersion`, queue summary. Returns 503 with `status: "not_ready"` when a check fails. |
| `GET /api/metrics`           | `Authorization: Bearer $METRICS_TOKEN` | Structured JSON metrics. 404 when no token is configured.                                                                                                 |
| `GET :9464/health` (worker)  | none                                   | Worker liveness, last loop timestamp, queue counts. 503 when the loop is stale.                                                                           |
| `GET :9464/metrics` (worker) | `Authorization: Bearer $METRICS_TOKEN` | Worker metrics, queue and process data. 404 when no token is configured.                                                                                  |
| `GET /api/v1/pilot-metrics`  | admin session                          | Business/pilot metrics per tenant.                                                                                                                        |

Logs are single-line JSON with `timestamp`, `level`, `message`, and
`correlationId` where available. Sensitive keys (bank details, tokens, e-mail,
and similar) are redacted by the logger.

Metric names recorded by the API and worker:

- `http_requests_total{method,path,status}` and `http_request_duration_ms{method,path}`
- `http_server_errors_total{method,path}`
- `worker_jobs_processed_total{status}`, `worker_polls_empty_total`
- `worker_queue_pending`

Path labels are normalized (`/api/v1/cases/:id`), so cardinality stays bounded.

## Alerting

Prometheus-compatible rules live in `ops/alerts/agentic-invoice.rules.yml`
(server errors, queue backlog, dead letters, stale worker, 429 flood, p95
latency). Scrape both endpoints with the metrics token:

```yaml
scrape_configs:
  - job_name: agentic-invoice-web
    metrics_path: /api/metrics
    params: { format: ["prometheus"] }
    authorization: { credentials: "<METRICS_TOKEN>" }
    static_configs: [{ targets: ["web:3000"] }]
  - job_name: agentic-invoice-worker
    metrics_path: /metrics
    params: { format: ["prometheus"] }
    authorization: { credentials: "<METRICS_TOKEN>" }
    static_configs: [{ targets: ["worker:9464"] }]
```

JSON is the default format when `format` is omitted.

Import `ops/grafana/agentic-invoice.dashboard.json` into Grafana (select the
Prometheus data source when prompted). It charts request rate, 5xx ratio,
p95 latency, 429s, queue depth, worker loop age, processed jobs, dead letters,
and RSS.

### Scheduled maintenance

`docker compose` runs a `maintenance` service that executes `pnpm maintenance`
every `MAINTENANCE_INTERVAL_SECONDS` (default daily): the retention sweep and a
backup with retention. Without containers, schedule the same command:

```cron
15 2 * * * cd /srv/agentic-invoice && pnpm maintenance >> /var/log/agentic-invoice-maintenance.log 2>&1
```

## Reverse proxy and TLS

- Terminate TLS at a reverse proxy; forward `X-Forwarded-For`, but only from
  that proxy. Clients must not be able to reach the app directly, otherwise the
  forwarded header is spoofable for rate limiting and session IP tracking.
- Set `BETTER_AUTH_URL` to the public `https://` origin and list any additional
  origins in `BETTER_AUTH_TRUSTED_ORIGINS`.

## Backup

Take a backup before every upgrade and on a regular schedule.

- Automated (WAL-safe snapshot via `VACUUM INTO`, object-store copy, manifest
  with SHA-256, and retention):
  ```bash
  BACKUP_DIR=/backup BACKUP_RETENTION=7 pnpm backup
  ```
  Schedule it (cron/systemd timer or a sidecar) with `INVOICE_DB_PATH` and
  `INVOICE_OBJECT_STORE_PATH` set. With S3 object storage, back up the bucket
  with your provider's tooling; the manifest records `objectsIncluded: false`.
- Manual SQLite fallback:
  ```bash
  sqlite3 "$INVOICE_DB_PATH" ".backup '/backup/agentic-invoice-$(date +%F).db'"
  ```
  Do not copy the `.db` file alone while the app is running: WAL data lives in
  `-wal`/`-shm` files. If you must copy files, stop both processes first.
- Object store: back up `INVOICE_OBJECT_STORE_PATH` (or the configured S3
  bucket) together with the database. The database references originals whose
  SHA-256 integrity is checked during processing.
- Store backups encrypted, off-host, and apply the same retention rules as
  production data.

## Restore

1. Stop `web` and `worker`.
2. Move the current database and `-wal`/`-shm` files aside.
3. Restore the database file and the matching object-store snapshot:
   ```bash
   pnpm backup --restore /backup/backup-<timestamp> --force
   ```
   The restore verifies `PRAGMA integrity_check` and keeps the previous
   database as `*.pre-restore-<timestamp>`.
4. Start `worker`, then `web`.
5. Verify `GET /api/ready` returns 200 and spot-check a case's audit trail.
6. Run a restore drill against a scratch path at least once per quarter.

## Upgrades and migrations

- Migrations are versioned with `PRAGMA user_version` and applied
  transactionally on startup (`packages/infra/src/database.ts`).
- A database written by a newer app version is refused at startup instead of
  being modified. Never run an older image against a newer volume.
- Rollback means restoring the pre-upgrade backup; there are no down
  migrations.

## Incident procedures

### Worker is not processing

1. `GET /api/v1/pilot-metrics` (admin) or `/api/ready` → check `queue` counts.
2. Inspect container logs for `worker.loop_failed` / `worker.fatal`.
3. Dead-letter jobs (`jobs.status = 'dead_letter'`, `last_error`) require
   investigation of the root cause first. After fixing it, requeue a single job
   under change control:
   ```sql
   UPDATE jobs
   SET status = 'pending', attempts = 0, last_error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = '<job-id>' AND status = 'dead_letter';
   ```
   Never bulk-requeue: processing is retried and must not create duplicate
   external actions.

### AI assistance unavailable

Summaries return `status = "unavailable"` and are surfaced as such. Parsing,
validation, matching, and case review keep working by design. Check the model
provider configuration and worker logs; do not work around the failure by
pasting unvalidated model output into cases.

### 429 responses

Clients receive `Retry-After` (API) or `x-retry-after` (Better Auth). Confirm
the source is legitimate load before raising `RATE_LIMIT_MAX` /
`RATE_LIMIT_ANON_MAX`. Repeated 401 then 429 traffic from one IP is expected
when rate limiting an unauthenticated flood.

### Disk full or readiness failing on `object_store`

`/api/ready` reports the failing check. Free or expand the volume that holds
the database and object store; SQLite needs free space for WAL checkpoints.
After cleanup, re-check readiness and worker logs for processing failures.

### Suspected secret compromise

1. Rotate `BETTER_AUTH_SECRET` (all sessions are invalidated), `METRICS_TOKEN`,
   `SUPPLIER_DIRECTORY_TOKEN`, intake tokens (`POST /api/v1/email-intake-token`
   rotates the tenant token), and any S3 credentials.
2. Restart the services and revoke old credentials at the provider.
3. Preserve logs and audit events for investigation before pruning anything.

## Security checklist before real customer data

- TLS everywhere; secrets in a secret manager; least-privilege S3/ERP accounts.
- Data-processing agreement, retention/deletion policy, and subprocessor review
  completed (technical specification §3.11).
- Backups encrypted and restorable (test a restore). Keep
  `FIELD_ENCRYPTION_KEY` in the secret manager: encrypted supplier fields are
  unrecoverable without it, and backups inherit that dependency.
- Metrics endpoint reachable only from the monitoring network.
- Reverse proxy strips client-supplied forwarding headers.
- Legal, tax, and security review completed for the target deployment.
