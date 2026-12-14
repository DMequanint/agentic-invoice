import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asUUID, isValidIban, type Principal } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  createPaymentProposal,
  createServiceContext,
  decidePaymentApproval,
  exportPaymentProposal,
  processNextJob,
  proposePaymentApproval,
  reconcilePaymentProposal,
  submitDocument,
  type ServiceContext,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);
const creator: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000041"),
  roles: ["viewer", "reviewer", "admin"],
};
const approver: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000042"),
  roles: ["viewer", "reviewer", "admin"],
};
const fixture = readFileSync(join(process.cwd(), "fixtures", "invoices", "valid-ubl.xml"));

let context: ServiceContext;
let database: Database;
let exportDir: string;
let counter = 0;
const key = (prefix: string): string => `${prefix}-${(counter += 1)}`;

beforeEach(() => {
  counter = 0;
  exportDir = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `export-${Math.random()}`,
  );
  vi.stubEnv("PAYMENT_EXPORT_DIR", exportDir);
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `payment-run-${Date.now()}-${Math.random()}`,
  );
  database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  context = createServiceContext({
    db: database,
    store: new LocalObjectStore(join(root, "objects")),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(exportDir, { recursive: true, force: true });
  database.close();
});

async function prepareInvoice() {
  const submitted = await submitDocument(context, {
    principal: creator,
    filename: "valid-ubl.xml",
    mimeType: "application/xml",
    data: fixture,
    correlationId: "corr-invoice",
    idempotencyKey: key("document"),
  });
  await processNextJob(context);
  const invoice = context.repos.invoices.findByDocumentId(tenantId, submitted.document.id);
  if (!invoice) throw new Error("invoice not created");
  return invoice.id;
}

describe("payment preparation", () => {
  it("validates IBAN checksums", async () => {
    expect(isValidIban("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(isValidIban("DE89 3704 0044 0532 0130 01")).toBe(false);
    expect(isValidIban("not-an-iban")).toBe(false);
  });

  it("prepares, approves, exports and reconciles a payment batch", async () => {
    const invoiceId = await prepareInvoice();
    const created = createPaymentProposal(context, {
      principal: creator,
      request: { invoiceIds: [invoiceId] },
      correlationId: "corr-payment",
      idempotencyKey: key("create"),
    });
    expect(created.proposal.status).toBe("draft");
    expect(created.lines).toHaveLength(1);
    const line = created.lines[0]!;

    expect(() =>
      exportPaymentProposal(context, {
        principal: approver,
        proposalId: created.proposal.id,
        correlationId: "corr-export-early",
        idempotencyKey: key("export"),
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));

    const proposed = proposePaymentApproval(context, {
      principal: creator,
      proposalId: created.proposal.id,
      correlationId: "corr-propose",
      idempotencyKey: key("propose"),
    });
    expect(proposed.proposal.status).toBe("pending_approval");

    expect(() =>
      decidePaymentApproval(context, {
        principal: creator,
        approvalId: proposed.approval.id,
        decision: "approved",
        reason: "Selbst freigegeben",
        correlationId: "corr-self",
        idempotencyKey: key("decide"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));

    const decided = decidePaymentApproval(context, {
      principal: approver,
      approvalId: proposed.approval.id,
      decision: "approved",
      reason: "Geprüft",
      correlationId: "corr-decide",
      idempotencyKey: key("decide"),
    });
    expect(decided.proposal.status).toBe("approved");

    const exportKey = key("export");
    const exported = exportPaymentProposal(context, {
      principal: approver,
      proposalId: created.proposal.id,
      correlationId: "corr-export",
      idempotencyKey: exportKey,
    });
    expect(exported.fileContent).toContain("pain.001");
    expect(exported.fileContent).toContain(line.remittanceInformation);
    expect(exported.exportRecord.channel).toBe("bank_portal_file");
    expect(exported.exportRecord.externalRef).toMatch(/^file:/);
    const artifact = join(exportDir, exported.exportRecord.externalRef.slice("file:".length));
    expect(existsSync(artifact)).toBe(true);
    expect(readFileSync(artifact, "utf8")).toBe(exported.fileContent);
    const replayed = exportPaymentProposal(context, {
      principal: approver,
      proposalId: created.proposal.id,
      correlationId: "corr-export",
      idempotencyKey: exportKey,
    });
    expect(replayed.replayed).toBe(true);
    expect(replayed.fileContent).toBe(exported.fileContent);

    const reconciled = reconcilePaymentProposal(context, {
      principal: creator,
      proposalId: created.proposal.id,
      request: {
        source: "bank_statement",
        lines: [
          {
            amountMinorUnits: line.amountMinorUnits,
            currency: line.currency,
            remittanceInformation: line.remittanceInformation,
          },
        ],
      },
      correlationId: "corr-reconcile",
      idempotencyKey: key("reconcile"),
    });
    expect(reconciled.reconciliation.outcome).toBe("matched");
    expect(reconciled.proposal.status).toBe("reconciled");
  });

  it("rejects an approval whose content hash no longer matches", async () => {
    const invoiceId = await prepareInvoice();
    const created = createPaymentProposal(context, {
      principal: creator,
      request: { invoiceIds: [invoiceId] },
      correlationId: "corr-payment",
      idempotencyKey: key("create"),
    });
    const proposed = proposePaymentApproval(context, {
      principal: creator,
      proposalId: created.proposal.id,
      correlationId: "corr-propose",
      idempotencyKey: key("propose"),
    });
    context.repos.paymentProposals.update(tenantId, created.proposal.id, {
      contentHash: "f".repeat(64),
    });
    expect(() =>
      decidePaymentApproval(context, {
        principal: approver,
        approvalId: proposed.approval.id,
        decision: "approved",
        reason: "Geprüft",
        correlationId: "corr-decide",
        idempotencyKey: key("decide"),
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });
});
