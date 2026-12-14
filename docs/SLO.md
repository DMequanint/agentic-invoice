# Service-level objectives

Baseline SLOs for the current single-instance deployment (Next.js web +
polling worker + SQLite/object store). They are starting points to be
re-baselined after a pilot; they are not contractual commitments.

## Measurement

- API metrics: Prometheus scrape of `/api/metrics` and the worker `:9464/metrics`
  (see `docs/RUNBOOK.md`). `http_requests_total{status}` and
  `http_request_duration_ms{quantile}` are the primary series.
- Business metrics: `GET /api/v1/pilot-metrics` (admin).
- Local capacity reference: `pnpm bench` (100 EN 16931 XML invoices through
  upload + processing on a developer machine: ~56 invoices/s, p95 upload
  ~1.7 ms, p95 processing ~22 ms). Treat these as relative indicators, not
  production capacity numbers.

## Objectives

| SLO                                  | Target                            | Measured by                                                  | Alert                                                     |
| ------------------------------------ | --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| API availability (non-5xx responses) | 99.5% per 30 days                 | `http_server_errors_total` / `http_requests_total`           | `AgenticInvoiceServerErrors`                              |
| API latency, reads                   | p95 < 500 ms                      | `http_request_duration_ms{quantile="0.95"}`                  | `AgenticInvoiceSlowRequests`                              |
| API latency, writes                  | p95 < 2 s                         | same series, write paths                                     | `AgenticInvoiceSlowRequests`                              |
| Document processing                  | p95 < 10 s per document           | `invoice.process_job` spans + `document.ready` audit timing  | pilot metrics                                             |
| Queue freshness                      | p95 pending age < 5 min           | `worker_queue_pending`, `worker_last_loop_timestamp_seconds` | `AgenticInvoiceQueueBacklog`, `AgenticInvoiceWorkerStale` |
| Dead letters                         | 0 per 30 min                      | `worker_jobs_processed_total{status="dead_letter"}`          | `AgenticInvoiceDeadLetter`                                |
| Rate limiting                        | < 5 rejected requests/s sustained | `http_requests_total{status="429"}`                          | `AgenticInvoiceRateLimitFlood`                            |

## Error budget policy

- 99.5% availability over 30 days allows ~3.6 hours of failed responses.
- When more than half of the budget is consumed: freeze non-critical
  write-path changes, review the 5xx breakdown by path, and prioritize
  reliability fixes.
- When the budget is exhausted: only reliability and security changes ship
  until a post-incident review is complete.

## Assumptions and limits

- Single web instance, single worker, one shared SQLite volume. Horizontal
  scaling invalidates these numbers and requires the Postgres port described in
  `docs/RUNBOOK.md`.
- Latency excludes client-side rendering, large file uploads, and external
  ERP/model providers.
- SLOs must be re-measured after: Postgres adoption, model provider changes,
  or a 10x increase in document volume.
