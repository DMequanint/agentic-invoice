import Link from "next/link";
import { asUUID, formatMessage, getLabels, invoiceRecordToJson } from "@invoice/domain";
import { getCaseDetail, getServiceContext } from "@invoice/services";
import { CaseActions } from "@/components/case-actions";
import { SummaryPanel } from "@/components/summary-panel";
import { pagePrincipal } from "@/lib/auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ caseId: string }> };

export default async function CaseDetailPage({ params }: Params) {
  const { caseId } = await params;
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const labels = getLabels(locale);
  const detail = getCaseDetail(services, principal.tenantId, asUUID(caseId));
  const invoice = detail.invoice ? invoiceRecordToJson(detail.invoice) : null;
  const outboxEntries = services.repos.outbox.findByCaseId(principal.tenantId, detail.case.id);
  const money = (value: { currency: string; minorUnits: string } | null) =>
    value ? formatMoney(value.minorUnits, value.currency, locale) : "—";

  return (
    <>
      <p className="small">
        <Link href="/cases">{t("caseDetail.allCases")}</Link>
      </p>
      <h1>{t("caseDetail.title", { caseId: detail.case.id.slice(0, 8) })}</h1>
      <p className="subtitle">
        <span className="badge status">
          {labels.caseStatus[detail.case.status as keyof typeof labels.caseStatus] ??
            detail.case.status}
        </span>{" "}
        {t("caseDetail.versionCreated", {
          version: detail.case.version,
          createdAt: formatDateTime(detail.case.createdAt, locale),
        })}
        {detail.case.resolutionReason
          ? t("caseDetail.reasonSuffix", { reason: detail.case.resolutionReason })
          : ""}
      </p>

      <section className="card">
        <h2>{t("caseDetail.invoiceData")}</h2>
        <div className="grid">
          <div>
            <div className="field-label">{t("caseDetail.supplier")}</div>
            <div className="field-value">{invoice?.supplier.name ?? "—"}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.invoiceNumber")}</div>
            <div className="field-value">{invoice?.invoiceNumber ?? "—"}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.issued")}</div>
            <div className="field-value">{formatDate(invoice?.issueDate, locale)}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.due")}</div>
            <div className="field-value">{formatDate(invoice?.dueDate, locale)}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.net")}</div>
            <div className="field-value">{money(invoice?.netTotal ?? null)}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.tax")}</div>
            <div className="field-value">{money(invoice?.taxTotal ?? null)}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.gross")}</div>
            <div className="field-value">{money(invoice?.grossTotal ?? null)}</div>
          </div>
          <div>
            <div className="field-label">{t("caseDetail.lineItems")}</div>
            <div className="field-value">{invoice?.lineItems.length ?? 0}</div>
          </div>
        </div>
        {invoice && Object.keys(invoice.sourceMap).length > 0 && (
          <details style={{ marginTop: 18 }}>
            <summary className="small">{t("caseDetail.showSourceMapping")}</summary>
            <div className="small">
              {Object.entries(invoice.sourceMap).map(([field, location]) => (
                <div key={field}>
                  <strong>{field}</strong>:{" "}
                  <span className="evidence">{location.documentLocation}</span> —{" "}
                  <span className="evidence">{location.originalValue}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      <section className="card">
        <h2>{t("caseDetail.findings", { count: detail.findings.length })}</h2>
        {detail.findings.length === 0 ? (
          <p className="muted">{t("caseDetail.noFindings")}</p>
        ) : (
          detail.findings.map((finding) => (
            <div className={`finding ${finding.severity}`} key={finding.id}>
              <div>
                <span className={`badge ${finding.severity}`}>
                  {labels.severity[finding.severity as keyof typeof labels.severity] ??
                    finding.severity}
                </span>{" "}
                <strong>{formatMessage(finding.messageKey, finding.messageParams, locale)}</strong>
              </div>
              <div className="finding-meta">
                {labels.category[finding.category as keyof typeof labels.category] ??
                  finding.category}{" "}
                · {finding.ruleId} v{finding.ruleVersion} · {finding.status}
              </div>
              {finding.evidenceRefs.length > 0 && (
                <div className="finding-meta evidence">
                  {t("common.evidence")}: {finding.evidenceRefs.join(" · ")}
                </div>
              )}
            </div>
          ))
        )}
      </section>

      <SummaryPanel
        caseId={detail.case.id}
        initial={
          detail.summary
            ? {
                status: detail.summary.status,
                output: detail.summary.output as never,
                reason: null,
                provider: detail.summary.provider,
                model: detail.summary.model,
                promptVersion: detail.summary.promptVersion,
                inputRefs: detail.summary.inputRefs,
              }
            : null
        }
      />

      <CaseActions
        caseId={detail.case.id}
        version={detail.case.version}
        assigneeId={detail.case.assigneeId}
        proposals={detail.proposals.map((proposal) => ({
          id: proposal.id,
          kind: proposal.kind,
          payload: proposal.payload,
          status: proposal.status,
          createdAt: proposal.createdAt,
        }))}
        approvals={detail.approvals.map((approval) => ({
          id: approval.id,
          proposalId: approval.proposalId,
          actionFingerprint: approval.actionFingerprint,
          status: approval.status,
          expiresAt: approval.expiresAt,
        }))}
      />

      <section className="card">
        <h2>{t("caseDetail.internalOutbox", { count: outboxEntries.length })}</h2>
        {outboxEntries.length === 0 ? (
          <p className="muted">{t("caseDetail.noOutbox")}</p>
        ) : (
          <ul className="timeline">
            {outboxEntries.map((entry) => (
              <li key={entry.id}>
                <span className="evidence">{formatDateTime(entry.createdAt, locale)}</span> ·{" "}
                <span className="badge info">{entry.actionName}</span> ·{" "}
                <span className="badge">
                  {t("common.target")}: {entry.payload.destination}
                </span>{" "}
                ·{" "}
                <span className="badge">
                  {t("common.sendStatus")}: {entry.payload.sendStatus}
                </span>
                <div>
                  <strong>{entry.payload.subject}</strong>
                </div>
                <pre className="draft-body">{entry.payload.body}</pre>
                <div className="small muted">
                  {t("common.policy")} {entry.payload.policyVersion} · {t("common.fingerprint")}{" "}
                  {entry.actionFingerprint.slice(0, 16)}… ·{" "}
                  {t("caseDetail.outboxApproval", { approverId: entry.approverId.slice(0, 8) })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("caseDetail.comments")}</h2>
        {detail.comments.length === 0 ? (
          <p className="muted">{t("caseDetail.noComments")}</p>
        ) : (
          <ul className="timeline">
            {detail.comments.map((comment) => (
              <li key={comment.id}>
                <strong>{comment.authorId.slice(0, 8)}</strong> ·{" "}
                {formatDateTime(comment.createdAt, locale)}
                <div>{comment.body}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("caseDetail.auditTrail")}</h2>
        <ul className="timeline">
          {detail.auditEvents.map((event) => (
            <li key={event.id}>
              <span className="evidence">{formatDateTime(event.timestamp, locale)}</span> ·{" "}
              {event.eventType} · {event.actorType} {event.actorId.slice(0, 8)} ·{" "}
              {t("common.correlation")} {event.correlationId.slice(0, 12)}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
