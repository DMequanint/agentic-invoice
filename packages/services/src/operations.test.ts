import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, type Principal } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  createProposal,
  createServiceContext,
  getCaseDetail,
  listOperationsJobs,
  processNextJob,
  retryDeadLetterJob,
  revokeApproval,
  submitDocument,
  type ServiceContext,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);
const admin: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000031"),
  roles: ["viewer", "reviewer", "admin"],
};
const reviewer: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000032"),
  roles: ["viewer", "reviewer"],
};
const fixture = readFileSync(
  join(process.cwd(), "fixtures", "invoices", "amount-mismatch-ubl.xml"),
);

let context: ServiceContext;
let database: Database;
let counter = 0;
const key = (prefix: string): string => `${prefix}-${(counter += 1)}`;

beforeEach(() => {
  counter = 0;
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `operations-${Date.now()}-${Math.random()}`,
  );
  database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  context = createServiceContext({
    db: database,
    store: new LocalObjectStore(join(root, "objects")),
  });
});

afterEach(() => {
  database.close();
});

async function uploadAndProcess() {
  const submitted = await submitDocument(context, {
    principal: admin,
    filename: "amount-mismatch-ubl.xml",
    mimeType: "application/xml",
    data: fixture,
    correlationId: key("corr"),
    idempotencyKey: key("upload"),
  });
  const processed = await processNextJob(context);
  return { submitted, processed };
}

describe("operations", () => {
  it("lists jobs for admins only", async () => {
    await uploadAndProcess();
    const list = listOperationsJobs(context, admin, { status: "pending" });
    expect(list.items.length).toBeGreaterThanOrEqual(0);
    expect(list.byStatus).toBeTypeOf("object");
    expect(() => listOperationsJobs(context, reviewer)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
  });

  it("requeues dead-letter jobs with an audit trail", async () => {
    const { submitted } = await uploadAndProcess();
    expect(() =>
      retryDeadLetterJob(context, {
        principal: admin,
        jobId: submitted.jobId,
        correlationId: "corr-retry",
        idempotencyKey: key("retry"),
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));

    database
      .prepare(
        "UPDATE jobs SET status = 'dead_letter', attempts = 3, last_error = 'boom' WHERE id = ?",
      )
      .run(submitted.jobId);

    const result = retryDeadLetterJob(context, {
      principal: admin,
      jobId: submitted.jobId,
      correlationId: "corr-retry-ok",
      idempotencyKey: key("retry-ok"),
    });
    expect(result.job.status).toBe("pending");
    expect(context.repos.jobs.findById(tenantId, submitted.jobId)).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
    });
    expect(
      context.repos.audit
        .findByTenant(tenantId, 100)
        .some((event) => event.eventType === "job.retried"),
    ).toBe(true);

    expect(() =>
      retryDeadLetterJob(context, {
        principal: reviewer,
        jobId: submitted.jobId,
        correlationId: "corr-retry-denied",
        idempotencyKey: key("retry-denied"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("revokes a pending approval exactly once", async () => {
    const { processed } = await uploadAndProcess();
    const detail = getCaseDetail(context, tenantId, processed.caseId!);
    const { approval } = createProposal(context, {
      principal: admin,
      caseId: detail.case.id,
      kind: "clarification_draft",
      payload: {},
      correlationId: "corr-proposal",
      idempotencyKey: key("proposal"),
      expectedVersion: detail.case.version,
    });

    const revoked = revokeApproval(context, {
      principal: admin,
      approvalId: approval.id,
      reason: "Falscher Empfänger",
      correlationId: "corr-revoke",
      idempotencyKey: key("revoke"),
    });
    expect(revoked.approval.status).toBe("revoked");
    expect(context.repos.approvals.findById(tenantId, approval.id)?.status).toBe("revoked");
    expect(
      context.repos.audit
        .findByTenant(tenantId, 100)
        .some((event) => event.eventType === "approval.revoked"),
    ).toBe(true);

    expect(() =>
      revokeApproval(context, {
        principal: admin,
        approvalId: approval.id,
        reason: "Noch einmal",
        correlationId: "corr-revoke-2",
        idempotencyKey: key("revoke-2"),
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));

    expect(() =>
      revokeApproval(context, {
        principal: reviewer,
        approvalId: approval.id,
        reason: "Unbefugt",
        correlationId: "corr-revoke-denied",
        idempotencyKey: key("revoke-denied"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});
