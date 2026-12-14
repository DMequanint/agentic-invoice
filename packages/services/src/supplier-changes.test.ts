import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, defaultSupplierChangePolicy, type Principal, type UUID } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  amendSupplierChangeFields,
  applySupplierChange,
  cancelSupplierChangeCase,
  createServiceContext,
  createSubsidiary,
  createSupplierChangeCase,
  decideSupplierChangeApproval,
  escalateSupplierChangeCase,
  getSupplierChangeCase,
  proposeSupplierChangeApproval,
  reconcileSupplierChange,
  recordSupplierVerification,
  registerSupplier,
  registerTrustedSupplierContact,
  reopenSupplierChangeCase,
  updateSupplierChangePolicy,
  type ServiceContext,
  type SupplierDirectoryAdapter,
  type SupplierDirectoryWriteInput,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);

const requester: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000011"),
  roles: ["viewer", "reviewer"],
};
const verifier: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000012"),
  roles: ["viewer", "reviewer"],
};
const verifierAdmin: Principal = { ...verifier, roles: ["viewer", "reviewer", "admin"] };
const approver: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000013"),
  roles: ["viewer", "reviewer", "admin"],
};
const requesterAdmin: Principal = { ...requester, roles: ["viewer", "reviewer", "admin"] };
const otherTenant: Principal = {
  tenantId: asUUID("10000000-0000-4000-8000-000000000002"),
  userId: verifier.userId,
  roles: ["viewer", "reviewer", "admin"],
};

const PROPOSED_IBAN = "DE12 3456 7890 1234 5678 90";
const PROPOSED_IBAN_NORMALIZED = "DE12345678901234567890";

let context: ServiceContext;
let database: Database;
let counter = 0;

function key(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

beforeEach(() => {
  counter = 0;
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `supplier-run-${Date.now()}-${Math.random()}`,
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

function seedSupplier() {
  const supplier = registerSupplier(context, {
    principal: approver,
    data: {
      name: "Musterliefer GmbH",
      contactEmail: "einkauf@muster.example",
      contactPhone: "+49 30 111111",
      bankAccountIban: "DE89 3704 0044 0532 0130 00",
      bankAccountBic: "COBADEFFXXX",
    },
    correlationId: "corr-seed-supplier",
    idempotencyKey: key("supplier"),
  });
  const contact = registerTrustedSupplierContact(context, {
    principal: approver,
    data: {
      supplierId: supplier.id,
      name: "Buchhaltung (hinterlegt)",
      channel: "phone",
      value: "+49 30 999999",
    },
    correlationId: "corr-seed-contact",
    idempotencyKey: key("contact"),
  });
  return { supplier, contact };
}

function createChange(
  supplierId: UUID,
  fields: Array<{
    fieldName:
      | "legalName"
      | "contactEmail"
      | "contactPhone"
      | "addressLine"
      | "bankAccountIban"
      | "bankAccountBic";
    proposedValue: string;
    sourceDocumentRef?: string;
  }> = [
    {
      fieldName: "bankAccountIban",
      proposedValue: PROPOSED_IBAN,
      sourceDocumentRef: "email:change-request-1",
    },
  ],
) {
  return createSupplierChangeCase(context, {
    principal: requester,
    request: {
      supplierId,
      requestSource: "manual",
      reason: "Geänderte Bankverbindung laut Lieferantenmail",
      fields,
    },
    correlationId: "corr-change",
    idempotencyKey: key("change"),
  });
}

function verify(
  caseId: UUID,
  trustedContactRef: UUID,
  options: {
    outcome?: "confirmed" | "denied";
    channel?: "phone" | "secure_portal";
    principal?: Principal;
    notes?: string;
  } = {},
) {
  return recordSupplierVerification(context, {
    principal: options.principal ?? verifier,
    caseId,
    expectedVersion: 1,
    request: {
      trustedContactRef,
      channel: options.channel ?? "phone",
      outcome: options.outcome ?? "confirmed",
      evidenceRef: "callback:1",
      notes: options.notes,
    },
    correlationId: "corr-verify",
    idempotencyKey: key("verify"),
  });
}

function propose(caseId: UUID, expectedVersion = 1, principal: Principal = requester) {
  return proposeSupplierChangeApproval(context, {
    principal,
    caseId,
    expectedVersion,
    reason: "Verifiziert, Freigabe zur Änderung",
    correlationId: "corr-propose",
    idempotencyKey: key("propose"),
  });
}

function decide(
  approvalId: UUID,
  decision: "approved" | "rejected" | "needs_more_evidence" = "approved",
  principal: Principal = approver,
) {
  return decideSupplierChangeApproval(context, {
    principal,
    approvalId,
    decision,
    reason: "Bankverbindung geprüft",
    correlationId: "corr-decide",
    idempotencyKey: key("decide"),
  });
}

function approvedChange() {
  const { supplier, contact } = seedSupplier();
  const created = createChange(supplier.id);
  verify(created.id, contact.id);
  const proposed = propose(created.id);
  const decided = decide(proposed.approval.id);
  return { supplier, contact, created, proposed, decided };
}

class FakeSupplierDirectory implements SupplierDirectoryAdapter {
  readonly name = "fake-erp";
  failAfterWrite = false;
  staleRead = false;

  constructor(private readonly repos: ServiceContext["repos"]) {}

  async read(tenantId: UUID, supplierId: UUID) {
    const supplier = this.repos.suppliers.findById(tenantId, supplierId);
    return this.staleRead && supplier ? { ...supplier, bankAccountIban: "DE00" } : supplier;
  }

  async write(input: SupplierDirectoryWriteInput) {
    const supplier = this.repos.suppliers.updateWithinTransaction(
      input.tenantId,
      input.supplierId,
      input.patch,
      input.expectedVersion,
    );
    if (this.failAfterWrite) throw new Error("connector timeout after write");
    return { supplier, externalRef: `fake-erp:supplier:${supplier.id}:v${supplier.version}` };
  }
}

describe("supplier change verification", () => {
  it("opens a case without touching the active supplier record", () => {
    const { supplier } = seedSupplier();
    const created = createChange(supplier.id);

    expect(created.status).toBe("verification_required");
    expect(created.changeSetHash).toMatch(/^[0-9a-f]{64}$/);
    expect(created.riskFlags).toContain("payment_destination_change");

    const detail = getSupplierChangeCase(context, approver, created.id);
    expect(detail.fields).toHaveLength(1);
    expect(detail.fields[0]!.fieldName).toBe("bankAccountIban");
    expect(detail.fields[0]!.proposedValue).toBe(PROPOSED_IBAN);
    expect(context.repos.suppliers.findById(tenantId, supplier.id)?.bankAccountIban).toBe(
      "DE89370400440532013000",
    );
  });

  it("masks bank details for reviewers and reveals them only to admins", () => {
    const { supplier } = seedSupplier();
    const created = createChange(supplier.id);
    const reviewerView = getSupplierChangeCase(context, verifier, created.id);
    const adminView = getSupplierChangeCase(context, approver, created.id);

    expect(reviewerView.fields[0]!.proposedValue).not.toContain("5678");
    expect(reviewerView.fields[0]!.proposedValue).toContain("7890");
    expect(adminView.fields[0]!.proposedValue).toBe(PROPOSED_IBAN);
    expect(reviewerView.canViewSensitiveValues).toBe(false);
    expect(adminView.canViewSensitiveValues).toBe(true);
  });

  it("rejects contact details supplied by the change request as verification evidence", () => {
    const { supplier } = seedSupplier();
    const requestSupplied = registerTrustedSupplierContact(context, {
      principal: approver,
      data: {
        supplierId: supplier.id,
        name: "Angeblich Lieferant",
        channel: "phone",
        value: "+49 30 555555",
      },
      correlationId: "corr-request-supplied",
      idempotencyKey: key("contact"),
    });
    const created = createChange(supplier.id, [
      { fieldName: "contactPhone", proposedValue: "+49 30 555555", sourceDocumentRef: "email:1" },
    ]);
    expect(() => verify(created.id, requestSupplied.id)).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("rejects a trusted contact established after the change request", async () => {
    const { supplier } = seedSupplier();
    const created = createChange(supplier.id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const laterContact = registerTrustedSupplierContact(context, {
      principal: approver,
      data: {
        supplierId: supplier.id,
        name: "Später angelegt",
        channel: "phone",
        value: "+49 30 777777",
      },
      correlationId: "corr-later-contact",
      idempotencyKey: key("contact"),
    });
    expect(() => verify(created.id, laterContact.id)).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("rejects a verification channel that differs from the stored trusted route", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    expect(() => verify(created.id, contact.id, { channel: "secure_portal" })).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("enforces requester, verifier and approver separation", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    expect(() => verify(created.id, contact.id, { principal: requester })).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );

    verify(created.id, contact.id);
    const proposed = propose(created.id);
    expect(() => decide(proposed.approval.id, "approved", requesterAdmin)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
    expect(() => decide(proposed.approval.id, "approved", verifierAdmin)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
    expect(decide(proposed.approval.id).case.status).toBe("approved");
  });

  it("keeps the supplier unchanged until an approved change is applied", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    verify(created.id, contact.id);
    const proposed = propose(created.id);
    expect(context.repos.suppliers.findById(tenantId, supplier.id)?.bankAccountIban).toBe(
      "DE89370400440532013000",
    );
    decide(proposed.approval.id);
    expect(context.repos.suppliers.findById(tenantId, supplier.id)?.bankAccountIban).toBe(
      "DE89370400440532013000",
    );
  });

  it("invalidates an approval when the change set is amended", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    verify(created.id, contact.id);
    const proposed = propose(created.id);
    const amended = amendSupplierChangeFields(context, {
      principal: requester,
      caseId: created.id,
      expectedVersion: 2,
      request: {
        supplierId: supplier.id,
        requestSource: "manual",
        reason: "Korrigierte Angabe",
        fields: [{ fieldName: "bankAccountIban", proposedValue: "DE44 5000 0000 1111 2222 33" }],
      },
      correlationId: "corr-amend",
      idempotencyKey: key("amend"),
    });
    expect(amended.status).toBe("verification_required");
    expect(amended.changeSetHash).not.toBe(proposed.approval.changeSetHash);
    expect(() => decide(proposed.approval.id)).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("rejects an approval whose change-set hash no longer matches the case", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    verify(created.id, contact.id);
    const proposed = propose(created.id);
    context.repos.supplierChangeCases.updateWithinTransaction(
      tenantId,
      created.id,
      { changeSetHash: "f".repeat(64) },
      2,
    );
    expect(() => decide(proposed.approval.id)).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("applies an approved change idempotently and verifies the authoritative record", async () => {
    const { supplier, created } = approvedChange();
    const idempotencyKey = key("apply");
    const applied = await applySupplierChange(context, {
      principal: approver,
      caseId: created.id,
      correlationId: "corr-apply",
      idempotencyKey,
    });
    expect(applied.case.status).toBe("applied");
    expect(applied.case.applyStatus).toBe("applied");
    expect(applied.supplier.bankAccountIban).toBe(PROPOSED_IBAN_NORMALIZED);
    expect(context.repos.suppliers.findById(tenantId, supplier.id)?.bankAccountIban).toBe(
      PROPOSED_IBAN_NORMALIZED,
    );
    expect(applied.case.externalRef).toContain("local-erp:supplier:");

    const replayed = await applySupplierChange(context, {
      principal: approver,
      caseId: applied.case.id,
      correlationId: "corr-apply-replay",
      idempotencyKey,
    });
    expect(replayed.replayed).toBe(true);
    expect(replayed.case.id).toBe(applied.case.id);
  });

  it("fails closed into uncertain on a concurrent supplier change and reconciles", async () => {
    const { supplier, created } = approvedChange();
    context.repos.suppliers.updateWithinTransaction(
      tenantId,
      supplier.id,
      { contactEmail: "neu@muster.example" },
      1,
    );
    await expect(
      applySupplierChange(context, {
        principal: approver,
        caseId: created.id,
        correlationId: "corr-apply-conflict",
        idempotencyKey: key("apply"),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "VERSION_CONFLICT" }));
    const uncertain = getSupplierChangeCase(context, approver, created.id).case;
    expect(uncertain.status).toBe("uncertain");
    expect(uncertain.applyStatus).toBe("uncertain");

    await expect(
      reconcileSupplierChange(context, {
        principal: approver,
        caseId: created.id,
        expectedVersion: uncertain.version,
        correlationId: "corr-reconcile-fail",
        idempotencyKey: key("reconcile"),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));

    context.repos.suppliers.updateWithinTransaction(
      tenantId,
      supplier.id,
      { bankAccountIban: PROPOSED_IBAN_NORMALIZED },
      2,
    );
    const reconciled = await reconcileSupplierChange(context, {
      principal: approver,
      caseId: created.id,
      expectedVersion: uncertain.version,
      correlationId: "corr-reconcile",
      idempotencyKey: key("reconcile"),
    });
    expect(reconciled.status).toBe("applied");
    expect(reconciled.externalRef).toContain("local-erp:supplier:");
  });

  it("returns needs_more_evidence to verification and blocks unconfirmed approval", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    verify(created.id, contact.id);
    const proposed = propose(created.id);
    decide(proposed.approval.id, "needs_more_evidence");
    const detail = getSupplierChangeCase(context, approver, created.id);
    expect(detail.case.status).toBe("verification_required");
    expect(detail.approvals[0]!.decision).toBe("needs_more_evidence");

    verify(created.id, contact.id, { outcome: "denied" });
    expect(() => propose(created.id, detail.case.version)).toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );

    const override = proposeSupplierChangeApproval(context, {
      principal: approver,
      caseId: created.id,
      expectedVersion: detail.case.version,
      reason: "Ausnahme dokumentiert",
      overrideVerification: true,
      correlationId: "corr-override",
      idempotencyKey: key("override"),
    });
    expect(override.approval.overrideVerification).toBe(true);
  });

  it("keeps tenant boundaries on read, decide and apply", async () => {
    const { created } = approvedChange();
    expect(() => getSupplierChangeCase(context, otherTenant, created.id)).toThrow(
      expect.objectContaining({ code: "NOT_FOUND" }),
    );
    await expect(
      applySupplierChange(context, {
        principal: otherTenant,
        caseId: created.id,
        correlationId: "corr-foreign-apply",
        idempotencyKey: key("apply"),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
  });

  it("requires a fresh verification after the change set is amended", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    verify(created.id, contact.id);
    amendSupplierChangeFields(context, {
      principal: requester,
      caseId: created.id,
      expectedVersion: 1,
      request: {
        supplierId: supplier.id,
        requestSource: "manual",
        reason: "Korrigierte Angabe",
        fields: [{ fieldName: "bankAccountIban", proposedValue: "DE44 5000 0000 1111 2222 33" }],
      },
      correlationId: "corr-amend-verification",
      idempotencyKey: key("amend"),
    });
    expect(() => propose(created.id, 2)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("supports cancellation and reopening", () => {
    const { supplier } = seedSupplier();
    const created = createChange(supplier.id);
    const escalated = escalateSupplierChangeCase(context, {
      principal: requester,
      caseId: created.id,
      expectedVersion: 1,
      reason: "Auffällige Bankverbindung",
      correlationId: "corr-escalate",
      idempotencyKey: key("escalate"),
    });
    expect(escalated.escalated).toBe(true);
    const cancelled = cancelSupplierChangeCase(context, {
      principal: requester,
      caseId: created.id,
      expectedVersion: 2,
      correlationId: "corr-cancel",
      idempotencyKey: key("cancel"),
    });
    expect(cancelled.status).toBe("cancelled");
    const reopened = reopenSupplierChangeCase(context, {
      principal: requester,
      caseId: created.id,
      expectedVersion: 3,
      correlationId: "corr-reopen",
      idempotencyKey: key("reopen"),
    });
    expect(reopened.status).toBe("verification_required");
  });

  it("redacts bank details from verification notes and audit payloads", () => {
    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    const { verification } = verify(created.id, contact.id, {
      notes: `Telefonisch bestätigt: ${PROPOSED_IBAN}`,
    });
    expect(verification.notesRedacted).not.toContain(PROPOSED_IBAN_NORMALIZED);
    const auditJson = JSON.stringify(
      context.repos.supplierChangeAudit.findByCaseId(tenantId, created.id),
    );
    expect(auditJson).not.toContain(PROPOSED_IBAN);
    expect(auditJson).not.toContain(PROPOSED_IBAN_NORMALIZED);
  });

  it("recovers an interrupted connector write through reconciliation", async () => {
    const { created } = approvedChange();
    const adapter = new FakeSupplierDirectory(context.repos);
    adapter.failAfterWrite = true;
    context.supplierDirectory = adapter;

    await expect(
      applySupplierChange(context, {
        principal: approver,
        caseId: created.id,
        correlationId: "corr-connector-fail",
        idempotencyKey: key("apply"),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    const uncertain = getSupplierChangeCase(context, approver, created.id).case;
    expect(uncertain.status).toBe("uncertain");
    expect(uncertain.applyStatus).toBe("uncertain");

    const reconciled = await reconcileSupplierChange(context, {
      principal: approver,
      caseId: created.id,
      expectedVersion: uncertain.version,
      correlationId: "corr-connector-reconcile",
      idempotencyKey: key("reconcile"),
    });
    expect(reconciled.status).toBe("applied");
    expect(reconciled.externalRef).toContain("fake-erp:supplier:");
  });

  it("marks a post-write mismatch uncertain and reconciles once the record matches", async () => {
    const { created } = approvedChange();
    const adapter = new FakeSupplierDirectory(context.repos);
    adapter.staleRead = true;
    context.supplierDirectory = adapter;

    const applied = await applySupplierChange(context, {
      principal: approver,
      caseId: created.id,
      correlationId: "corr-stale-read",
      idempotencyKey: key("apply"),
    });
    expect(applied.case.status).toBe("uncertain");

    adapter.staleRead = false;
    const reconciled = await reconcileSupplierChange(context, {
      principal: approver,
      caseId: created.id,
      expectedVersion: applied.case.version,
      correlationId: "corr-stale-reconcile",
      idempotencyKey: key("reconcile"),
    });
    expect(reconciled.status).toBe("applied");
  });

  it("applies tenant-configured policy versions", () => {
    const updated = updateSupplierChangePolicy(context, {
      principal: approver,
      policy: {
        ...defaultSupplierChangePolicy(),
        requireSeparateVerifier: false,
        approvalExpiresAfterMinutes: 30,
      },
      correlationId: "corr-policy",
      idempotencyKey: key("policy"),
    });
    expect(updated.policyVersion).toBe("supplier-change-v2");
    expect(updated.requireSeparateVerifier).toBe(false);

    const { supplier, contact } = seedSupplier();
    const created = createChange(supplier.id);
    expect(() => verify(created.id, contact.id, { principal: requester })).not.toThrow();
  });

  it("rejects policy updates from non-admins", () => {
    expect(() =>
      updateSupplierChangePolicy(context, {
        principal: requester,
        policy: defaultSupplierChangePolicy(),
        correlationId: "corr-policy-denied",
        idempotencyKey: key("policy"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("resolves subsidiary policy overrides over the tenant default", () => {
    const subsidiary = createSubsidiary(context, {
      principal: approver,
      request: { name: "Tochter Süd" },
      correlationId: "corr-sub",
      idempotencyKey: key("subsidiary"),
    });
    updateSupplierChangePolicy(context, {
      principal: approver,
      subsidiaryId: subsidiary.id,
      policy: { ...defaultSupplierChangePolicy(), requireSeparateVerifier: false },
      correlationId: "corr-policy-sub",
      idempotencyKey: key("policy"),
    });
    const supplier = registerSupplier(context, {
      principal: approver,
      data: { name: "Süd GmbH", subsidiaryId: subsidiary.id },
      correlationId: "corr-supplier-sub",
      idempotencyKey: key("supplier"),
    });
    const contact = registerTrustedSupplierContact(context, {
      principal: approver,
      data: {
        supplierId: supplier.id,
        name: "Süd Kontakt",
        channel: "phone",
        value: "+49 89 123456",
      },
      correlationId: "corr-contact-sub",
      idempotencyKey: key("contact"),
    });
    const created = createChange(supplier.id);
    expect(() => verify(created.id, contact.id, { principal: requester })).not.toThrow();
  });
});
