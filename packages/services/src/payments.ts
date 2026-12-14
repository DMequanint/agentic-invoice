import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUDIT_EVENT_TYPES,
  PAYMENT_APPROVAL_DECISIONS,
  asUUID,
  badRequestError,
  forbiddenError,
  newUUID,
  notFoundError,
  paymentProposalInputSchema,
  paymentReconciliationInputSchema,
  type PaymentApproval,
  type PaymentApprovalDecision,
  type PaymentExport,
  type PaymentLine,
  type PaymentProposal,
  type PaymentReconciliation,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { actionFingerprint, requireRole, sha256 } from "@invoice/infra";
import { runIdempotent, type ServiceContext } from "./context";
import { resolveSubsidiary } from "./subsidiaries";

function parseInput<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success || result.data === undefined) {
    throw badRequestError("error.supplierChange.invalidInput");
  }
  return result.data;
}

export interface PaymentProposalDetail {
  proposal: PaymentProposal;
  lines: PaymentLine[];
  approvals: PaymentApproval[];
  exports: PaymentExport[];
  reconciliations: PaymentReconciliation[];
}

export function getPaymentProposal(
  context: ServiceContext,
  tenantId: UUID,
  proposalId: UUID,
): PaymentProposalDetail {
  const proposal = context.repos.paymentProposals.findById(tenantId, proposalId);
  if (!proposal) throw notFoundError("error.payment.notFound", {}, { proposalId });
  return {
    proposal,
    lines: context.repos.paymentLines.findByProposal(tenantId, proposalId),
    approvals: context.repos.paymentApprovals.findByProposal(tenantId, proposalId),
    exports: context.repos.paymentExports.findByProposal(tenantId, proposalId),
    reconciliations: context.repos.paymentReconciliations.findByProposal(tenantId, proposalId),
  };
}

export function listPaymentProposals(
  context: ServiceContext,
  principal: Principal,
): PaymentProposal[] {
  return context.repos.paymentProposals.list(principal.tenantId);
}

export function createPaymentProposal(
  context: ServiceContext,
  input: {
    principal: Principal;
    request: unknown;
    correlationId: string;
    idempotencyKey: string;
  },
): PaymentProposalDetail {
  requireRole(input.principal, "reviewer");
  const parsed = parseInput(paymentProposalInputSchema, input.request);
  const tenantId = input.principal.tenantId;

  return runIdempotent(context, tenantId, "payment.create", input.idempotencyKey, () => {
    const subsidiary = resolveSubsidiary(
      context,
      input.principal,
      parsed.subsidiaryId ? asUUID(parsed.subsidiaryId) : null,
    );
    const invoices = parsed.invoiceIds.map((raw) => {
      const invoice = context.repos.invoices.findById(tenantId, asUUID(raw));
      if (!invoice) throw notFoundError("error.invoice.notFound", {}, { invoiceId: raw });
      if (!invoice.grossTotal || !invoice.currency) {
        throw badRequestError("error.payment.invalidInvoice", { invoiceId: raw });
      }
      return invoice;
    });
    const currency = invoices[0]!.currency!;
    const mismatched = invoices.find((invoice) => invoice.currency !== currency);
    if (mismatched) {
      throw badRequestError("error.currencyMismatch", {
        left: currency,
        right: mismatched.currency ?? "?",
      });
    }

    const proposalId = newUUID();
    const lines: PaymentLine[] = invoices.map((invoice) => {
      const supplier = invoice.supplier.name
        ? (context.repos.suppliers.findByTenantAndName(tenantId, invoice.supplier.name)[0] ?? null)
        : null;
      return {
        id: newUUID(),
        tenantId,
        proposalId,
        invoiceId: invoice.id,
        supplierId: supplier?.id ?? null,
        beneficiaryRef: supplier?.id ?? (invoice.supplier.name?.trim() || "unknown-supplier"),
        amountMinorUnits: invoice.grossTotal!.minorUnits.toString(),
        currency,
        remittanceInformation: invoice.invoiceNumber ?? `invoice:${invoice.id}`,
        dueDate: invoice.dueDate,
        status: "included",
      };
    });
    const contentHash = actionFingerprint({
      subsidiaryId: subsidiary.id,
      currency,
      lines: lines.map((line) => [
        line.invoiceId,
        line.beneficiaryRef,
        line.amountMinorUnits,
        line.currency,
        line.remittanceInformation,
      ]),
    });
    const proposal: PaymentProposal = {
      id: proposalId,
      tenantId,
      subsidiaryId: subsidiary.id,
      currency,
      status: "draft",
      contentHash,
      createdBy: input.principal.userId,
      createdAt: new Date().toISOString(),
      approvedAt: null,
    };
    context.db.transaction(() => {
      context.repos.paymentProposals.insert(proposal);
      context.repos.paymentLines.insertMany(lines);
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.PAYMENT_PROPOSAL_CREATED,
        correlationId: input.correlationId,
        payload: {
          proposalId,
          subsidiaryId: subsidiary.id,
          lineCount: lines.length,
          contentHash,
          totalMinorUnits: lines
            .reduce((sum, line) => sum + BigInt(line.amountMinorUnits), 0n)
            .toString(),
        },
      });
    });
    return {
      proposal,
      lines,
      approvals: [],
      exports: [],
      reconciliations: [],
    };
  });
}

export function proposePaymentApproval(
  context: ServiceContext,
  input: {
    principal: Principal;
    proposalId: UUID;
    correlationId: string;
    idempotencyKey: string;
  },
): { approval: PaymentApproval; proposal: PaymentProposal } {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;

  return runIdempotent(context, tenantId, "payment.propose", input.idempotencyKey, () => {
    const proposal = context.repos.paymentProposals.findById(tenantId, input.proposalId);
    if (!proposal)
      throw notFoundError("error.payment.notFound", {}, { proposalId: input.proposalId });
    if (proposal.status !== "draft") {
      throw badRequestError("error.supplierChange.invalidStatus", { status: proposal.status });
    }
    const approval: PaymentApproval = {
      id: newUUID(),
      tenantId,
      proposalId: proposal.id,
      approverId: null,
      contentHash: proposal.contentHash,
      decision: null,
      reason: null,
      decidedAt: null,
    };
    const updated = context.db.transaction(() => {
      context.repos.paymentApprovals.insert(approval);
      const next = context.repos.paymentProposals.update(tenantId, proposal.id, {
        status: "pending_approval",
      });
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.PAYMENT_APPROVAL_PROPOSED,
        correlationId: input.correlationId,
        approvalRef: approval.id,
        payload: {
          proposalId: proposal.id,
          approvalId: approval.id,
          contentHash: approval.contentHash,
        },
      });
      return next;
    });
    return { approval, proposal: updated };
  });
}

export function decidePaymentApproval(
  context: ServiceContext,
  input: {
    principal: Principal;
    approvalId: UUID;
    decision: PaymentApprovalDecision;
    reason: string;
    correlationId: string;
    idempotencyKey: string;
  },
): { approval: PaymentApproval; proposal: PaymentProposal } {
  requireRole(input.principal, "admin");
  if (!(PAYMENT_APPROVAL_DECISIONS as readonly string[]).includes(input.decision)) {
    throw badRequestError("error.approval.invalidDecision");
  }
  const tenantId = input.principal.tenantId;

  return runIdempotent(context, tenantId, "payment.decide", input.idempotencyKey, () => {
    const approval = context.repos.paymentApprovals.findById(tenantId, input.approvalId);
    if (!approval) {
      throw notFoundError(
        "error.payment.approvalNotFound",
        {},
        {
          approvalId: input.approvalId,
        },
      );
    }
    const proposal = context.repos.paymentProposals.findById(tenantId, approval.proposalId);
    if (!proposal)
      throw notFoundError("error.payment.notFound", {}, { proposalId: approval.proposalId });
    if (approval.contentHash !== proposal.contentHash) {
      throw badRequestError("error.payment.staleApproval");
    }
    if (proposal.createdBy === input.principal.userId) {
      throw forbiddenError("error.payment.selfApproval");
    }
    return context.db.transaction(() => {
      const decided = context.repos.paymentApprovals.updateDecision(
        tenantId,
        approval.id,
        input.decision,
        input.principal.userId,
        input.reason.trim() || null,
      );
      const status =
        input.decision === "approved"
          ? "approved"
          : input.decision === "rejected"
            ? "rejected"
            : "draft";
      const updated = context.repos.paymentProposals.update(tenantId, proposal.id, {
        status,
        approvedAt: input.decision === "approved" ? new Date().toISOString() : null,
      });
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.PAYMENT_APPROVAL_DECIDED,
        correlationId: input.correlationId,
        approvalRef: approval.id,
        payload: {
          proposalId: proposal.id,
          approvalId: approval.id,
          decision: input.decision,
          reason: input.reason.trim(),
          contentHash: proposal.contentHash,
        },
      });
      return { approval: decided, proposal: updated };
    });
  });
}

function cents(minorUnits: string): string {
  const value = BigInt(minorUnits);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}

function buildSepaReviewFile(proposal: PaymentProposal, lines: PaymentLine[]): string {
  const total = lines.reduce((sum, line) => sum + BigInt(line.amountMinorUnits), 0n).toString();
  const transactions = lines
    .map(
      (line) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${escapeXml(line.id)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="${escapeXml(line.currency)}">${cents(line.amountMinorUnits)}</InstdAmt></Amt>
        <Cdtr><Nm>${escapeXml(line.beneficiaryRef)}</Nm></Cdtr>
        <RmtInf><Ustrd>${escapeXml(line.remittanceInformation)}</Ustrd></RmtInf>
      </CdtTrfTxInf>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>review-${escapeXml(proposal.id)}</MsgId>
      <CreDtTm>${escapeXml(proposal.createdAt)}</CreDtTm>
      <NbOfTxs>${lines.length}</NbOfTxs>
      <CtrlSum>${cents(total)}</CtrlSum>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>review-${escapeXml(proposal.id)}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${lines.length}</NbOfTxs>
      <CtrlSum>${cents(total)}</CtrlSum>
${transactions}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>`;
}

export function exportPaymentProposal(
  context: ServiceContext,
  input: {
    principal: Principal;
    proposalId: UUID;
    correlationId: string;
    idempotencyKey: string;
  },
): { exportRecord: PaymentExport; fileContent: string; replayed: boolean } {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;

  const cached = context.repos.idempotency.get(tenantId, "payment.export", input.idempotencyKey);
  if (cached !== null) {
    return { ...(cached as { exportRecord: PaymentExport; fileContent: string }), replayed: true };
  }

  const detail = getPaymentProposal(context, tenantId, input.proposalId);
  if (detail.proposal.status !== "approved") {
    throw badRequestError("error.payment.notApproved");
  }
  const included = detail.lines.filter((line) => line.status === "included");
  const fileContent = buildSepaReviewFile(detail.proposal, included);
  const fileHash = sha256(fileContent);
  const exportDirectory = process.env.PAYMENT_EXPORT_DIR;
  const exportFilename = `${detail.proposal.id}-${fileHash.slice(0, 16)}.xml`;
  const exportRecord: PaymentExport = {
    id: newUUID(),
    tenantId,
    proposalId: detail.proposal.id,
    channel: "bank_portal_file",
    format: "pain.001.review.v1",
    fileHash,
    exportedBy: input.principal.userId,
    exportedAt: new Date().toISOString(),
    externalRef: exportDirectory
      ? `file:${exportFilename}`
      : `local-export:${fileHash.slice(0, 16)}`,
  };
  if (exportDirectory) {
    mkdirSync(exportDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(join(exportDirectory, exportFilename), fileContent, { mode: 0o600 });
  }
  context.db.transaction(() => {
    context.repos.paymentExports.insert(exportRecord);
    context.repos.paymentProposals.update(tenantId, detail.proposal.id, { status: "exported" });
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.PAYMENT_EXPORTED,
      correlationId: input.correlationId,
      payload: {
        proposalId: detail.proposal.id,
        exportId: exportRecord.id,
        channel: exportRecord.channel,
        format: exportRecord.format,
        fileHash,
        note: "review_artifact_no_bank_details",
      },
    });
  });
  const result = { exportRecord, fileContent };
  context.repos.idempotency.put(tenantId, "payment.export", input.idempotencyKey, result);
  return { ...result, replayed: false };
}

export function reconcilePaymentProposal(
  context: ServiceContext,
  input: {
    principal: Principal;
    proposalId: UUID;
    request: unknown;
    correlationId: string;
    idempotencyKey: string;
  },
): { reconciliation: PaymentReconciliation; proposal: PaymentProposal } {
  requireRole(input.principal, "reviewer");
  const parsed = parseInput(paymentReconciliationInputSchema, input.request);
  const tenantId = input.principal.tenantId;

  return runIdempotent(context, tenantId, "payment.reconcile", input.idempotencyKey, () => {
    const detail = getPaymentProposal(context, tenantId, input.proposalId);
    const open = detail.lines.filter((line) => line.status === "included");
    const remaining = [...parsed.lines];
    const matchedIds: UUID[] = [];
    for (const line of open) {
      const index = remaining.findIndex(
        (entry) =>
          entry.amountMinorUnits === line.amountMinorUnits &&
          entry.currency === line.currency &&
          entry.remittanceInformation.trim().toLowerCase() ===
            line.remittanceInformation.trim().toLowerCase(),
      );
      if (index >= 0) {
        remaining.splice(index, 1);
        matchedIds.push(line.id);
      }
    }
    const unmatchedLines = open.length - matchedIds.length + remaining.length;
    const outcome =
      matchedIds.length > 0 && unmatchedLines === 0
        ? "matched"
        : matchedIds.length > 0
          ? "partially_matched"
          : "rejected";
    const reconciliation: PaymentReconciliation = {
      id: newUUID(),
      tenantId,
      proposalId: detail.proposal.id,
      source: parsed.source,
      matchedLines: matchedIds.length,
      unmatchedLines,
      outcome,
      importedAt: new Date().toISOString(),
    };
    const updated = context.db.transaction(() => {
      for (const lineId of matchedIds) {
        context.repos.paymentLines.updateStatus(tenantId, lineId, "reconciled");
      }
      context.repos.paymentReconciliations.insert(reconciliation);
      const status =
        outcome === "matched"
          ? ("reconciled" as const)
          : outcome === "partially_matched"
            ? ("partially_reconciled" as const)
            : detail.proposal.status;
      const proposal = context.repos.paymentProposals.update(tenantId, detail.proposal.id, {
        status,
      });
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.PAYMENT_RECONCILED,
        correlationId: input.correlationId,
        payload: {
          proposalId: detail.proposal.id,
          reconciliationId: reconciliation.id,
          outcome,
          matchedLines: reconciliation.matchedLines,
          unmatchedLines: reconciliation.unmatchedLines,
          source: reconciliation.source,
        },
      });
      return proposal;
    });
    return { reconciliation, proposal: updated };
  });
}
