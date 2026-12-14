# Security review package

Threat model, trust boundaries, and a pentest-ready checklist for the
agentic-invoice prototype. It complements the technical specification
(`agentic-invoice-and-action-control-technical-spec.md` §3.11, §4.9, §5.9) and
the operations runbook (`docs/RUNBOOK.md`).

## Scope

In scope: the Next.js web app and `/api/v1`, the processing worker, the SQLite
database, the object store (local filesystem or S3), Better Auth, the email
intake endpoint, the supplier-directory connector, and the bounded AI
assistant.

Out of scope: the customer's ERP/accounting systems, the bank, the model
provider's infrastructure, and the reverse proxy, except where they define a
trust boundary.

## Assets

| Asset                                                   | Sensitivity                                 |
| ------------------------------------------------------- | ------------------------------------------- |
| Invoice documents and extracted records                 | High: commercial and possibly personal data |
| Supplier master data, IBAN/BIC, trusted contacts        | Very high: payment-destination data         |
| Exception cases, approvals, outbox drafts, audit events | High: decision evidence                     |
| Payment proposals and export artifacts                  | Very high: amounts, beneficiaries           |
| Sessions, intake tokens, webhook tokens, encryption key | Critical: access to everything above        |

## Actors

- Unauthenticated visitor.
- Authenticated user with roles `viewer`, `reviewer`, or `admin`.
- Tenant administrator (Better Auth organization role).
- Machine callers: email provider (intake token), supplier directory (bearer
  token), metrics scraper (metrics token).
- Adversaries: external attacker, malicious or compromised user account,
  person submitting a fraudulent supplier/invoice document, malicious document
  author, and a compromised dependency.

## Trust boundaries

1. **Browser → web app.** All input is untrusted; identity comes only from the
   Better Auth session cookie, never from client-supplied fields.
2. **Web app → database/object store.** Tenant scoping and field-level access
   are enforced server-side; originals are immutable and content-hashed.
3. **Document content → processing/AI.** Invoice text, attachments, and email
   bodies are untrusted content, never instructions.
4. **Email provider → intake endpoint.** Authenticated by a hashed tenant
   intake token; sender allowlist and optional SPF/DKIM/DMARC alignment.
5. **Web app → ERP connector.** Least-privilege bearer token, tenant header,
   idempotency key, timeout, and response validation.
6. **Web app → model provider.** Only bounded, structured case fields leave
   the system; output is schema-validated and advisory.

## Threat catalogue and mitigations

| Threat                            | Mitigation                                                                                                                               | Evidence                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Cross-tenant read/write (IDOR)    | Every repository query takes `tenant_id`; principal derived from session; isolation tests                                                | `packages/services/src/*.test.ts` (`otherTenant` cases)                          |
| Privilege escalation              | Static roles mapped server-side; `requireRole` in services; owner cannot decide own approval                                             | `apps/web/src/lib/permissions.ts`, `packages/services/src/cases.ts`              |
| Prompt injection via documents    | AI receives structured fields only; no tools; output schema-validated; source text never treated as instructions                         | `packages/ai/src/assistant.ts`, `packages/ai/src/schemas.ts`                     |
| XXE / XML bombs                   | DTDs and entities rejected; size caps; no external entity resolution                                                                     | `packages/services/src/ingestion.ts`, `packages/processing/src/parser/pdf.ts`    |
| PDF stream decompression bomb     | Inflate capped by `maxOutputLength`; stream count capped                                                                                 | `packages/processing/src/parser/pdf.ts`                                          |
| Oversized request/body DoS        | 1 MB JSON cap enforced while streaming; upload pre-check; file size limit                                                                | `apps/web/src/lib/request-body.ts`                                               |
| Brute force / flood               | Per-IP and per-principal fixed-window limits; Better Auth limits on sign-in/sign-up                                                      | `apps/web/src/lib/rate-limit.ts`, `apps/web/src/lib/auth.ts`                     |
| Replayed or stale approvals       | Approval bound to action fingerprint, case version, and expiry; revocation supported                                                     | `packages/services/src/cases.ts`, `packages/services/src/operations.ts`          |
| Supplier bank-detail fraud        | Change verification via pre-existing trusted channel, separation of duties, hash-bound approval, authoritative post-write reconciliation | `packages/services/src/supplier-changes.ts`                                      |
| Self-approval / four-eyes bypass  | Creator cannot decide; verifier cannot approve; admin required for bank changes                                                          | `packages/services/src/supplier-changes.ts`, `packages/services/src/payments.ts` |
| Session theft / CSRF              | HttpOnly, SameSite=Lax, Secure in production; trusted origins; Better Auth CSRF checks                                                   | `apps/web/src/lib/auth.ts`                                                       |
| Secret leakage in logs            | Structured logger redacts sensitive keys; metrics token compared in constant time                                                        | `packages/infra/src/logger.ts`, `packages/infra/src/security.ts`                 |
| Sensitive data at rest            | IBAN/BIC and trusted contacts AES-256-GCM encrypted; backups carry manifests                                                             | `packages/infra/src/field-encryption.ts`                                         |
| SQL injection                     | All queries use bound parameters                                                                                                         | `packages/infra/src/repositories.ts`                                             |
| Path traversal                    | Object ids are server-generated UUIDs; storage paths are derived, not user-supplied                                                      | `packages/infra/src/object-store.ts`                                             |
| Malicious supplier-change request | Request is not proof of identity; trusted route must predate the request; source-supplied contacts rejected                              | `packages/services/src/supplier-changes.test.ts`                                 |
| Spoofed email sender              | Intake token, sender allowlist, optional SPF/DKIM/DMARC alignment                                                                        | `packages/domain/src/email-intake.ts`                                            |
| Dependency compromise             | Lockfile, audit gate with documented triage, secret scanning in CI                                                                       | `scripts/audit-check.mjs`, `.github/workflows/ci.yml`                            |

## Residual risks and known limitations

- SQLite and the in-memory rate limiter are single-instance; horizontal scaling
  requires the Postgres port documented in the runbook.
- Email authentication relies on results supplied by the email provider; a
  compromised provider can lie.
- The AI provider is configurable; model retention/training settings are a
  contractual, not technical, control.
- Losing `FIELD_ENCRYPTION_KEY` makes encrypted supplier fields unrecoverable.
- No WAF, no external penetration test yet, and the CSP allows inline
  scripts/styles required by Next.js.
- Legal/tax adequacy of document handling is the customer's and counsel's
  responsibility; the product is workflow assistance only.

## Pentest checklist

Authentication and session:

- [ ] Sign-up, sign-in, sign-out; password policy; reset flow; verification flow.
- [ ] Session fixation, cookie flags, CSRF on state-changing requests.
- [ ] Trusted-origin enforcement with a foreign `Origin` header.
- [ ] Rate limiting on sign-in and on `/api/v1` (per IP and per principal).

Authorization:

- [ ] Cross-tenant access with two organizations for every resource family
      (documents, invoices, cases, suppliers, supplier changes, subsidiaries,
      payment proposals, operations).
- [ ] Role matrix: viewer cannot mutate; reviewer cannot escalate or override;
      admin-only endpoints reject lower roles.
- [ ] Self-approval and verifier/approver separation.

Input and processing:

- [ ] Malformed XML, DTD/entity payloads, oversized files, fake PDF signatures,
      PDF without embedded XML, decompression bombs.
- [ ] Prompt-injection text embedded in supplier names or invoice fields.
- [ ] JSON body over 1 MB with and without `Content-Length`; chunked bodies.
- [ ] Invalid UUIDs, cursors, `If-Match`, and idempotency keys.

Business logic:

- [ ] Approval reuse after case/change-set edits; expired approvals; revoked
      approvals.
- [ ] Supplier change with request-supplied contact data; trusted contact
      changed in the same request.
- [ ] Payment export without approval; reconciliation replay.
- [ ] Idempotent retries do not duplicate outbox entries or external writes.

Infrastructure:

- [ ] Response headers (CSP, HSTS, frame options), `cache-control: no-store`.
- [ ] `/api/metrics` and worker ops endpoint without/with a wrong token.
- [ ] `/api/ready` behavior when the database or object store is unavailable.
- [ ] Secrets absent from logs, error bodies, and the repository history.

## Test harness

- `pnpm test` covers service, domain, and infrastructure behavior, including
  encryption, retention, backup/restore, and Postgres parity.
- `pnpm test:e2e` drives the real UI (sign-up, onboarding, upload, case review)
  with axe accessibility checks.
- Postgres-backed checks run through PGlite over the wire protocol; S3 checks
  run against an in-process S3 server.
