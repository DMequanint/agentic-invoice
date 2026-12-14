"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { VERIFICATION_OUTCOMES, getLabels } from "@invoice/domain";
import { useLocale } from "@/components/locale-provider";

interface TrustedContactView {
  id: string;
  name: string;
  channel: string;
  value: string;
}

interface PendingApprovalView {
  id: string;
  changeSetHash: string;
  overrideVerification: boolean;
}

interface Props {
  caseId: string;
  version: number;
  status: string;
  trustedContacts: TrustedContactView[];
  latestVerificationOutcome: string | null;
  pendingApproval: PendingApprovalView | null;
  canReview: boolean;
  canAdmin: boolean;
}

const CANCELLABLE = [
  "new",
  "verification_required",
  "awaiting_approval",
  "approved",
  "rejected",
  "uncertain",
];
const REOPENABLE = ["rejected", "cancelled", "uncertain"];

export function SupplierChangeActions({
  caseId,
  version,
  status,
  trustedContacts,
  latestVerificationOutcome,
  pendingApproval,
  canReview,
  canAdmin,
}: Props) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const labels = getLabels(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedContactId, setSelectedContactId] = useState(trustedContacts[0]?.id ?? "");
  const [outcome, setOutcome] = useState("confirmed");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [notes, setNotes] = useState("");
  const [proposalReason, setProposalReason] = useState("");
  const [overrideVerification, setOverrideVerification] = useState(false);
  const [decision, setDecision] = useState("approved");
  const [decisionReason, setDecisionReason] = useState("");

  const selectedContact = trustedContacts.find((contact) => contact.id === selectedContactId);

  async function call(path: string, body: Record<string, unknown> = {}): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          "If-Match": String(version),
          "x-locale": locale,
        },
        body: JSON.stringify(body),
      });
      const json = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) throw new Error(json.error?.message ?? t("supplierActions.failed"));
      setNotes("");
      setEvidenceRef("");
      setProposalReason("");
      setDecisionReason("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  const base = `/api/v1/supplier-change-cases/${caseId}`;
  const canVerify = status === "verification_required" && canReview;
  const canPropose =
    (status === "verification_required" || status === "awaiting_approval") && canReview;

  return (
    <section className="card">
      <h2>{t("supplierActions.title")}</h2>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      {canVerify && (
        <>
          <h3 className="small muted">{t("supplierActions.verifyTitle")}</h3>
          {trustedContacts.length === 0 ? (
            <p className="muted">{t("supplierChangeDetail.noTrustedContacts")}</p>
          ) : (
            <>
              <div className="form-row">
                <select
                  aria-label={t("supplierActions.trustedContact")}
                  value={selectedContactId}
                  onChange={(event) => setSelectedContactId(event.target.value)}
                >
                  {trustedContacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name} · {contact.value}
                    </option>
                  ))}
                </select>
                <div className="small muted">
                  {t("supplierActions.channel")}:{" "}
                  {selectedContact
                    ? (labels.verificationChannel[
                        selectedContact.channel as keyof typeof labels.verificationChannel
                      ] ?? selectedContact.channel)
                    : "—"}
                </div>
              </div>
              <div className="form-row">
                <select
                  aria-label={t("supplierActions.outcome")}
                  value={outcome}
                  onChange={(event) => setOutcome(event.target.value)}
                >
                  {VERIFICATION_OUTCOMES.map((value) => (
                    <option key={value} value={value}>
                      {labels.verificationOutcome[value]}
                    </option>
                  ))}
                </select>
                <input
                  value={evidenceRef}
                  placeholder={t("supplierActions.evidenceRef")}
                  onChange={(event) => setEvidenceRef(event.target.value)}
                />
              </div>
              <div className="form-row">
                <textarea
                  aria-label={t("supplierActions.notes")}
                  rows={2}
                  value={notes}
                  placeholder={t("supplierActions.notes")}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </div>
              <button
                type="button"
                className="secondary"
                disabled={busy || !selectedContactId}
                onClick={() =>
                  call(`${base}/verification-records`, {
                    trustedContactRef: selectedContactId,
                    channel: selectedContact?.channel ?? "phone",
                    outcome,
                    evidenceRef: evidenceRef.trim() || null,
                    notes: notes.trim() || null,
                  })
                }
              >
                {t("supplierActions.recordVerification")}
              </button>
            </>
          )}
        </>
      )}

      {canPropose && (
        <>
          <h3 className="small muted" style={{ marginTop: 24 }}>
            {t("supplierActions.proposeTitle")}
          </h3>
          <div className="small muted">
            {t("supplierActions.outcome")}: {latestVerificationOutcome ?? "—"}
          </div>
          <div className="form-row">
            <textarea
              aria-label={t("supplierActions.proposalReason")}
              rows={2}
              value={proposalReason}
              placeholder={t("supplierActions.proposalReason")}
              onChange={(event) => setProposalReason(event.target.value)}
            />
          </div>
          {canAdmin && (
            <label className="small">
              <input
                type="checkbox"
                checked={overrideVerification}
                onChange={(event) => setOverrideVerification(event.target.checked)}
              />{" "}
              {t("supplierActions.override")}
            </label>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy || proposalReason.trim().length < 3}
            onClick={() =>
              call(`${base}/approval-proposals`, {
                reason: proposalReason,
                overrideVerification: overrideVerification || undefined,
              })
            }
          >
            {t("supplierActions.createApproval")}
          </button>
        </>
      )}

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("supplierActions.decideTitle")}
      </h3>
      {!pendingApproval ? (
        <p className="muted">{t("supplierActions.noPendingApproval")}</p>
      ) : !canAdmin ? (
        <p className="muted">{t("operations.accessDenied")}</p>
      ) : (
        <>
          <div className="evidence small">
            {t("supplierActions.binding")}: {pendingApproval.changeSetHash.slice(0, 16)}…
            {pendingApproval.overrideVerification && (
              <span className="badge error" style={{ marginLeft: 8 }}>
                override
              </span>
            )}
          </div>
          <div className="form-row" style={{ marginTop: 8 }}>
            <select
              aria-label={t("supplierActions.decision")}
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
            >
              <option value="approved">{t("supplierActions.approve")}</option>
              <option value="rejected">{t("supplierActions.reject")}</option>
              <option value="needs_more_evidence">{t("supplierActions.needsMoreEvidence")}</option>
            </select>
            <input
              value={decisionReason}
              placeholder={t("supplierActions.decisionReason")}
              onChange={(event) => setDecisionReason(event.target.value)}
            />
          </div>
          <button
            type="button"
            disabled={busy || decisionReason.trim().length < 3}
            onClick={() =>
              call(`/api/v1/approvals/${pendingApproval.id}/decision`, {
                decision,
                reason: decisionReason,
              })
            }
          >
            {t("supplierActions.decision")}
          </button>
        </>
      )}

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("supplierActions.applyTitle")}
      </h3>
      <div className="form-actions">
        {status === "approved" && canAdmin && (
          <button type="button" disabled={busy} onClick={() => call(`${base}/apply`)}>
            {t("supplierActions.apply")}
          </button>
        )}
        {status === "uncertain" && canAdmin && (
          <button type="button" disabled={busy} onClick={() => call(`${base}/reconcile`)}>
            {t("supplierActions.reconcile")}
          </button>
        )}
        {canReview && CANCELLABLE.includes(status) && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => call(`${base}/cancel`)}
          >
            {t("supplierActions.cancel")}
          </button>
        )}
        {canReview && REOPENABLE.includes(status) && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => call(`${base}/reopen`)}
          >
            {t("supplierActions.reopen")}
          </button>
        )}
        {canReview && status !== "applied" && status !== "cancelled" && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => call(`${base}/escalate`, { reason: decisionReason || undefined })}
          >
            {t("supplierActions.escalate")}
          </button>
        )}
      </div>
    </section>
  );
}
