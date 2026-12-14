import { formatMessage, translateError } from "@invoice/domain";
import { formatAiMessage } from "./messages";
import type { AssistantInput, AssistantOutput } from "./schemas";

export interface ModelProvider {
  readonly id: string;
  readonly model: string;
  generate(input: AssistantInput): Promise<AssistantOutput>;
}

export class DeterministicStubProvider implements ModelProvider {
  readonly id = "stub";
  readonly model = "deterministic-v2";

  async generate(input: AssistantInput): Promise<AssistantOutput> {
    const errors = input.findings.filter((finding) => finding.severity === "error");
    const warnings = input.findings.filter((finding) => finding.severity === "warning");
    const relevant = [...errors, ...warnings].slice(0, 6);
    const rationaleRefs = relevant.flatMap((finding) => finding.evidenceRefs).slice(0, 20);

    const locale = input.locale;
    const parts: string[] = [];
    parts.push(
      (input.invoiceNumber
        ? formatAiMessage("ai.summary.invoice", { invoiceNumber: input.invoiceNumber }, locale)
        : formatAiMessage("ai.summary.invoiceWithoutNumber", {}, locale)) +
        (input.supplierName
          ? ` ${formatAiMessage("ai.summary.supplier", { supplierName: input.supplierName }, locale)}`
          : "") +
        (input.grossTotal && input.currency
          ? ` ${formatAiMessage("ai.summary.total", { grossTotal: input.grossTotal, currency: input.currency }, locale)}`
          : "") +
        ".",
    );

    if (relevant.length === 0) {
      parts.push(formatAiMessage("ai.summary.noFindings", {}, locale));
    } else {
      parts.push(
        formatAiMessage(
          "ai.summary.findings",
          { errors: errors.length, warnings: warnings.length },
          locale,
        ),
      );
      for (const finding of relevant) {
        parts.push(`- ${formatMessage(finding.messageKey, finding.messageParams, locale)}`);
      }
    }
    parts.push(formatAiMessage("ai.summary.disclaimer", {}, locale));

    const missingEvidence = input.findings.some(
      (finding) => finding.severity !== "info" && finding.evidenceRefs.length === 0,
    );

    return {
      summary: parts.join(" ").slice(0, 1200),
      suggestedAction:
        errors.length > 0
          ? "request_clarification"
          : warnings.length > 0
            ? "assign_reviewer"
            : "manual_review",
      rationaleRefs,
      confidence: missingEvidence ? "low" : "high",
    };
  }
}

export class DisabledProvider implements ModelProvider {
  readonly id = "disabled";
  readonly model = "none";

  async generate(): Promise<AssistantOutput> {
    throw new Error(translateError("error.ai.modelDisabled"));
  }
}
