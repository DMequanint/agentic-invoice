import Link from "next/link";
import { asUUID, getLabels } from "@invoice/domain";
import { getServiceContext, getSupplierChangeCase } from "@invoice/services";
import { SupplierChangeActions } from "@/components/supplier-change-actions";
import { pagePrincipal } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ caseId: string }> };

export default async function SupplierChangeDetailPage({ params }: Params) {
  const { caseId } = await params;
  const principal = await pagePrincipal();
  const services = getServiceContext();
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  const labels = getLabels(locale);
  const detail = getSupplierChangeCase(services, principal, asUUID(caseId));
  const pendingApproval = detail.approvals.find((approval) => approval.status === "pending");
  const canReview = principal.roles.includes("reviewer");
  const canAdmin = principal.roles.includes("admin");

  return (
    <>
      <p className="small">
        <Link href="/supplier-changes">{t("supplierChangeDetail.back")}</Link>
      </p>
      <h1>{t("supplierChangeDetail.title", { caseId: detail.case.id.slice(0, 8) })}</h1>
      <p className="subtitle">
        <span className="badge status">
          {labels.supplierChangeStatus[
            detail.case.status as keyof typeof labels.supplierChangeStatus
          ] ?? detail.case.status}
        </span>{" "}
        {detail.case.escalated && (
          <span className="badge error" style={{ marginRight: 8 }}>
            {t("supplierActions.escalate")}
          </span>
        )}
        {t("supplierChangeDetail.versionCreated", {
          version: detail.case.version,
          createdAt: formatDateTime(detail.case.createdAt, locale),
        })}
      </p>

      <section className="card">
        <div className="grid">
          <div>
            <div className="field-label">{t("supplierChanges.supplier")}</div>
            <div className="field-value">{detail.supplier?.name ?? "—"}</div>
          </div>
          <div>
            <div className="field-label">{t("supplierChangeDetail.reason")}</div>
            <div className="field-value">{detail.case.reason}</div>
          </div>
          <div>
            <div className="field-label">{t("supplierChangeDetail.riskFlags")}</div>
            <div className="field-value small">
              {detail.case.riskFlags
                .map(
                  (flag) =>
                    labels.supplierChangeRisk[flag as keyof typeof labels.supplierChangeRisk] ??
                    flag,
                )
                .join(" · ") || "—"}
            </div>
          </div>
          <div>
            <div className="field-label">{t("supplierChangeDetail.applyState")}</div>
            <div className="field-value small">
              {detail.case.applyStatus} · {detail.case.externalRef ?? "—"}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>{t("supplierChangeDetail.comparison")}</h2>
        {!detail.canViewSensitiveValues && (
          <p className="small muted">{t("supplierChangeDetail.maskedHint")}</p>
        )}
        <table>
          <thead>
            <tr>
              <th scope="col">{t("supplierChangeDetail.field")}</th>
              <th scope="col">{t("supplierChangeDetail.current")}</th>
              <th scope="col">{t("supplierChangeDetail.proposed")}</th>
              <th scope="col">{t("supplierChangeDetail.source")}</th>
              <th scope="col">{t("supplierChangeDetail.verified")}</th>
            </tr>
          </thead>
          <tbody>
            {detail.fields.map((field) => (
              <tr key={field.id}>
                <td>
                  {labels.supplierField[field.fieldName as keyof typeof labels.supplierField] ??
                    field.fieldName}
                </td>
                <td className="evidence">{field.currentValue ?? "—"}</td>
                <td className="evidence">
                  <strong>{field.proposedValue}</strong>
                </td>
                <td className="small">{field.sourceDocumentRef ?? "—"}</td>
                <td className="small">
                  {field.verifiedValue ? field.verifiedValue.slice(0, 8) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>{t("supplierChangeDetail.trustedContacts")}</h2>
        {detail.trustedContacts.length === 0 ? (
          <p className="muted">{t("supplierChangeDetail.noTrustedContacts")}</p>
        ) : (
          <ul className="timeline">
            {detail.trustedContacts.map((contact) => (
              <li key={contact.id}>
                <strong>{contact.name}</strong> ·{" "}
                {labels.verificationChannel[
                  contact.channel as keyof typeof labels.verificationChannel
                ] ?? contact.channel}{" "}
                · <span className="evidence">{contact.value}</span> · {t("common.created")}{" "}
                {formatDateTime(contact.establishedAt, locale)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("supplierChangeDetail.verifications")}</h2>
        {detail.verifications.length === 0 ? (
          <p className="muted">{t("supplierChangeDetail.noVerifications")}</p>
        ) : (
          <ul className="timeline">
            {detail.verifications.map((verification) => (
              <li key={verification.id}>
                <span className="badge info">
                  {labels.verificationOutcome[
                    verification.outcome as keyof typeof labels.verificationOutcome
                  ] ?? verification.outcome}
                </span>{" "}
                {labels.verificationChannel[
                  verification.channel as keyof typeof labels.verificationChannel
                ] ?? verification.channel}{" "}
                · {verification.verifierId.slice(0, 8)} ·{" "}
                {formatDateTime(verification.attemptedAt, locale)}
                {verification.evidenceRef && (
                  <span className="evidence small"> · {verification.evidenceRef}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>{t("supplierChangeDetail.approvals")}</h2>
        {detail.approvals.length === 0 ? (
          <p className="muted">{t("supplierChangeDetail.noApprovals")}</p>
        ) : (
          <ul className="timeline">
            {detail.approvals.map((approval) => (
              <li key={approval.id}>
                <span className="badge status">{approval.status}</span>{" "}
                {approval.decision
                  ? (labels.supplierChangeDecision[
                      approval.decision as keyof typeof labels.supplierChangeDecision
                    ] ?? approval.decision)
                  : "—"}{" "}
                · {approval.approverId?.slice(0, 8) ?? "—"} ·{" "}
                {formatDateTime(approval.decidedAt ?? approval.createdAt, locale)}
                {approval.overrideVerification && (
                  <span className="badge error" style={{ marginLeft: 8 }}>
                    override
                  </span>
                )}
                <div className="small muted">
                  {t("supplierActions.binding")}: {approval.changeSetHash.slice(0, 16)}…
                  {approval.reason ? ` · ${approval.reason}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SupplierChangeActions
        caseId={detail.case.id}
        version={detail.case.version}
        status={detail.case.status}
        trustedContacts={detail.trustedContacts.map((contact) => ({
          id: contact.id,
          name: contact.name,
          channel: contact.channel,
          value: contact.value,
        }))}
        latestVerificationOutcome={detail.latestVerification?.outcome ?? null}
        pendingApproval={
          pendingApproval
            ? {
                id: pendingApproval.id,
                changeSetHash: pendingApproval.changeSetHash,
                overrideVerification: pendingApproval.overrideVerification,
              }
            : null
        }
        canReview={canReview}
        canAdmin={canAdmin}
      />

      <section className="card">
        <h2>{t("supplierChangeDetail.auditTrail")}</h2>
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
