import {
  AUDIT_EVENT_TYPES,
  DEFAULT_LOCALE,
  newUUID,
  type Locale,
  type UUID,
} from "@invoice/domain";
import type { SummaryRecord } from "@invoice/infra";
import type { AssistantInput, AssistantResult } from "@invoice/ai";
import type { ServiceContext } from "./context";
import { getCaseDetail } from "./cases";

export async function generateSummary(
  context: ServiceContext,
  tenantId: UUID,
  caseId: UUID,
  correlationId: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<AssistantResult> {
  const detail = getCaseDetail(context, tenantId, caseId);
  const invoice = detail.invoice;

  const input: AssistantInput = {
    caseId,
    supplierName: invoice?.supplier.name ?? null,
    invoiceNumber: invoice?.invoiceNumber ?? null,
    currency: invoice?.currency ?? null,
    grossTotal: invoice?.grossTotal?.toFixed() ?? null,
    issueDate: invoice?.issueDate ?? null,
    locale,
    findings: detail.findings.map((finding) => ({
      ruleId: finding.ruleId,
      category: finding.category,
      severity: finding.severity,
      messageKey: finding.messageKey,
      messageParams: finding.messageParams,
      evidenceRefs: finding.evidenceRefs,
    })),
  };

  const result = await context.assistant.summarize(input);
  const record: SummaryRecord = {
    id: newUUID(),
    tenantId,
    caseId,
    provider: result.provider,
    model: result.model,
    promptVersion: result.promptVersion,
    inputRefs: result.inputRefs,
    output: result.output,
    status: result.status,
    createdAt: new Date().toISOString(),
  };
  context.repos.summaries.insert(record);
  context.repos.audit.insert({
    tenantId,
    actorType: "agent",
    actorId: result.provider,
    eventType:
      result.status === "ok"
        ? AUDIT_EVENT_TYPES.SUMMARY_GENERATED
        : AUDIT_EVENT_TYPES.SUMMARY_UNAVAILABLE,
    caseId,
    correlationId,
    payload: {
      provider: result.provider,
      model: result.model,
      promptVersion: result.promptVersion,
      status: result.status,
      reason: result.reason,
      inputRefs: result.inputRefs,
    },
  });
  return result;
}

export function getSummary(
  context: ServiceContext,
  tenantId: UUID,
  caseId: UUID,
): SummaryRecord | null {
  return context.repos.summaries.findLatestByCase(tenantId, caseId);
}
