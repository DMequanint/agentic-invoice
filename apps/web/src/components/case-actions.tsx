"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/locale-provider";
import { formatDateTime } from "@/lib/format";
import type { UIKey } from "@/lib/locale-messages";

interface ProposalView {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  status: string;
  createdAt: string;
}

interface ApprovalView {
  id: string;
  proposalId: string;
  actionFingerprint: string;
  status: string;
  expiresAt: string;
}

const ACTION_LABELS: Record<string, UIKey> = {
  clarification_draft: "actions.kind.clarification_draft",
  clarification_outbox_record: "actions.kind.clarification_outbox_record",
  assign_reviewer: "actions.kind.assign_reviewer",
  accept_with_reason: "actions.kind.accept_with_reason",
};

function draftView(payload: Record<string, unknown>) {
  const recipientValue = payload.recipient;
  const recipient =
    recipientValue && typeof recipientValue === "object"
      ? (recipientValue as Record<string, unknown>)
      : {};
  return {
    subject: typeof payload.subject === "string" ? payload.subject : "—",
    body: typeof payload.body === "string" ? payload.body : "—",
    recipientRole: typeof recipient.role === "string" ? recipient.role : "—",
    recipientName: typeof recipient.name === "string" ? recipient.name : "—",
    recipientSource: typeof recipient.source === "string" ? recipient.source : "—",
    evidenceRefs: Array.isArray(payload.evidenceRefs)
      ? payload.evidenceRefs.filter((item): item is string => typeof item === "string")
      : [],
    impact: typeof payload.impact === "string" ? payload.impact : "—",
    destination: typeof payload.destination === "string" ? payload.destination : "—",
    sendStatus: typeof payload.sendStatus === "string" ? payload.sendStatus : "—",
  };
}

function outboxView(payload: Record<string, unknown>) {
  return {
    subject: typeof payload.subject === "string" ? payload.subject : "—",
    body: typeof payload.body === "string" ? payload.body : "—",
    evidenceRefs: Array.isArray(payload.evidenceRefs)
      ? payload.evidenceRefs.filter((item): item is string => typeof item === "string")
      : [],
    destination: typeof payload.destination === "string" ? payload.destination : "—",
    sendStatus: typeof payload.sendStatus === "string" ? payload.sendStatus : "—",
    policyVersion: typeof payload.policyVersion === "string" ? payload.policyVersion : "—",
  };
}

export function CaseActions({
  caseId,
  version,
  assigneeId,
  proposals,
  approvals,
}: {
  caseId: string;
  version: number;
  assigneeId: string | null;
  proposals: ProposalView[];
  approvals: ApprovalView[];
}) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [assignee, setAssignee] = useState(assigneeId ?? "");
  const [resolutionCode, setResolutionCode] = useState("accepted_with_reason");
  const [proposalKind, setProposalKind] = useState("clarification_draft");
  const approvedDrafts = proposals.filter(
    (item) => item.kind === "clarification_draft" && item.status === "approved",
  );
  const [selectedDraftId, setSelectedDraftId] = useState(approvedDrafts[0]?.id ?? "");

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
      if (!response.ok) throw new Error(json.error?.message ?? t("actions.actionFailed"));
      setComment("");
      setReason("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  const base = `/api/v1/cases/${caseId}`;

  return (
    <section className="card">
      <h2>{t("actions.title")}</h2>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      <h3 className="small muted">{t("actions.assignment")}</h3>
      <div className="form-row">
        <input
          type="text"
          value={assignee}
          placeholder={t("actions.assigneePlaceholder")}
          onChange={(event) => setAssignee(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="secondary"
        disabled={busy || !assignee}
        onClick={() => call(`${base}/assign`, { assigneeId: assignee })}
      >
        {t("actions.assign")}
      </button>

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("actions.comment")}
      </h3>
      <div className="form-row">
        <textarea
          aria-label={t("actions.comment")}
          rows={3}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="secondary"
        disabled={busy || !comment.trim()}
        onClick={() => call(`${base}/comments`, { body: comment })}
      >
        {t("actions.addComment")}
      </button>

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("actions.resolution")}
      </h3>
      <div className="form-row">
        <select
          aria-label={t("actions.resolution")}
          value={resolutionCode}
          onChange={(event) => setResolutionCode(event.target.value)}
        >
          <option value="accepted_with_reason">
            {t("actions.resolution.accepted_with_reason")}
          </option>
          <option value="corrected">{t("actions.resolution.corrected")}</option>
          <option value="supplier_contacted">{t("actions.resolution.supplier_contacted")}</option>
          <option value="duplicate_confirmed">{t("actions.resolution.duplicate_confirmed")}</option>
          <option value="not_an_exception">{t("actions.resolution.not_an_exception")}</option>
        </select>
      </div>
      <div className="form-row">
        <textarea
          aria-label={t("common.reason")}
          rows={2}
          value={reason}
          placeholder={t("actions.reasonPlaceholder")}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <div className="form-actions">
        <button
          type="button"
          disabled={busy || reason.trim().length < 3}
          onClick={() => call(`${base}/resolution`, { resolutionCode, reason })}
        >
          {t("actions.resolve")}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => call(`${base}/reopen`)}
        >
          {t("actions.reopen")}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => call(`${base}/escalate`)}
        >
          {t("actions.escalate")}
        </button>
      </div>

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("actions.proposalWithApproval")}
      </h3>
      <div className="form-row">
        <select
          aria-label={t("actions.proposalWithApproval")}
          value={proposalKind}
          onChange={(event) => setProposalKind(event.target.value)}
        >
          {Object.entries(ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </div>
      {proposalKind === "clarification_outbox_record" && (
        <div className="form-row">
          <select
            aria-label={t("actions.selectApprovedDraft")}
            value={selectedDraftId}
            onChange={(event) => setSelectedDraftId(event.target.value)}
            disabled={approvedDrafts.length === 0}
          >
            <option value="">{t("actions.selectApprovedDraft")}</option>
            {approvedDrafts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id.slice(0, 8)} · {formatDateTime(item.createdAt, locale)}
              </option>
            ))}
          </select>
          <div className="small muted">{t("actions.internalOutboxHint")}</div>
        </div>
      )}
      <button
        type="button"
        className="secondary"
        disabled={
          busy ||
          (proposalKind === "clarification_outbox_record" &&
            !selectedDraftId &&
            approvedDrafts.length === 0)
        }
        onClick={() =>
          call(`${base}/resolution-proposals`, {
            kind: proposalKind,
            payload:
              proposalKind === "assign_reviewer"
                ? { assigneeId: assignee || null }
                : proposalKind === "accept_with_reason"
                  ? { reason: reason || t("actions.resolution.accepted_with_reason") }
                  : proposalKind === "clarification_outbox_record"
                    ? { draftProposalId: selectedDraftId || approvedDrafts[0]?.id }
                    : {},
          })
        }
      >
        {t("actions.createProposal")}
      </button>

      {approvals
        .filter((approval) => approval.status === "pending")
        .map((approval) => {
          const proposal = proposals.find((item) => item.id === approval.proposalId);
          const draft =
            proposal?.kind === "clarification_draft" ? draftView(proposal.payload) : null;
          const outbox =
            proposal?.kind === "clarification_outbox_record" ? outboxView(proposal.payload) : null;
          return (
            <div className="card" key={approval.id} style={{ marginTop: 14 }}>
              <div className="field-label">{t("actions.approvalRequired")}</div>
              <div className="field-value">
                {proposal && ACTION_LABELS[proposal.kind]
                  ? t(ACTION_LABELS[proposal.kind] ?? "actions.actionFailed")
                  : (proposal?.kind ?? "")}
              </div>
              {draft ? (
                <div className="draft-box" style={{ marginTop: 12 }}>
                  <div className="field-label">{t("actions.draftReviewLabel")}</div>
                  <div style={{ marginTop: 6 }}>
                    <strong>{t("actions.recipient")}:</strong> {draft.recipientRole} (
                    {draft.recipientName})
                  </div>
                  <div className="small muted">
                    {t("actions.source")}: {draft.recipientSource}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <strong>{t("actions.subject")}:</strong> {draft.subject}
                  </div>
                  <pre className="draft-body">{draft.body}</pre>
                  <div className="small muted">
                    {t("actions.evidenceSources")}:{" "}
                    {draft.evidenceRefs.length ? draft.evidenceRefs.join(" · ") : "—"}
                  </div>
                  <div className="small muted">
                    {t("actions.impact")}: {draft.impact}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <span className="badge info">
                      {t("common.target")}: {draft.destination}
                    </span>{" "}
                    <span className="badge">
                      {t("common.sendStatus")}: {draft.sendStatus}
                    </span>
                  </div>
                  <div className="small muted" style={{ marginTop: 8 }}>
                    {t("actions.caseVersion")}: {version}
                  </div>
                </div>
              ) : outbox ? (
                <div className="draft-box" style={{ marginTop: 12 }}>
                  <div className="field-label">{t("actions.outboxReviewLabel")}</div>
                  <div style={{ marginTop: 6 }}>
                    <strong>{t("actions.subject")}:</strong> {outbox.subject}
                  </div>
                  <pre className="draft-body">{outbox.body}</pre>
                  <div className="small muted">
                    {t("actions.evidenceSources")}:{" "}
                    {outbox.evidenceRefs.length ? outbox.evidenceRefs.join(" · ") : "—"}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <span className="badge info">
                      {t("common.target")}: {outbox.destination}
                    </span>{" "}
                    <span className="badge">
                      {t("common.sendStatus")}: {outbox.sendStatus}
                    </span>{" "}
                    <span className="badge">
                      {t("common.policy")}: {outbox.policyVersion}
                    </span>
                  </div>
                  <div className="small muted" style={{ marginTop: 8 }}>
                    {t("actions.caseVersion")}: {version}
                  </div>
                </div>
              ) : (
                <div className="small muted">
                  {t("actions.exactAction")}: {JSON.stringify(proposal?.payload ?? {})} ·{" "}
                  {t("common.version")} {version}
                </div>
              )}
              <div className="evidence small">
                {t("actions.binding")}: {approval.actionFingerprint.slice(0, 16)}…
              </div>
              <div className="form-row" style={{ marginTop: 12 }}>
                <input
                  type="text"
                  value={reason}
                  placeholder={t("actions.approvalReasonPlaceholder")}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              <div className="form-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    call(`/api/v1/approvals/${approval.id}/decision`, {
                      decision: "approved",
                      reason,
                    })
                  }
                >
                  {t("actions.approve")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    call(`/api/v1/approvals/${approval.id}/decision`, {
                      decision: "rejected",
                      reason,
                    })
                  }
                >
                  {t("actions.reject")}
                </button>
              </div>
            </div>
          );
        })}
    </section>
  );
}
