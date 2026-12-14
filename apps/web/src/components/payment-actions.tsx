"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/locale-provider";

interface LineView {
  amountMinorUnits: string;
  currency: string;
  remittanceInformation: string;
}

interface Props {
  proposalId: string;
  status: string;
  pendingApprovalId: string | null;
  lines: LineView[];
}

export function PaymentActions({ proposalId, status, pendingApprovalId, lines }: Props) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [fileContent, setFileContent] = useState<string | null>(null);

  async function call(path: string, body: Record<string, unknown> = {}): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          "x-locale": locale,
        },
        body: JSON.stringify(body),
      });
      const json = (await response.json()) as {
        error?: { message?: string };
        fileContent?: string;
      };
      if (!response.ok) throw new Error(json.error?.message ?? t("paymentActions.failed"));
      if (json.fileContent) setFileContent(json.fileContent);
      setReason("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  const base = `/api/v1/payment-proposals/${proposalId}`;

  return (
    <section className="card">
      <h2>{t("paymentActions.title")}</h2>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      <div className="form-actions">
        {status === "draft" && (
          <button type="button" disabled={busy} onClick={() => call(`${base}/approval-proposals`)}>
            {t("paymentActions.propose")}
          </button>
        )}
        {status === "approved" && (
          <button type="button" disabled={busy} onClick={() => call(`${base}/export`)}>
            {t("paymentActions.export")}
          </button>
        )}
        {["exported", "partially_reconciled"].includes(status) && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() =>
              call(`${base}/reconciliations`, {
                source: "bank_statement",
                lines: lines.map((line) => ({
                  amountMinorUnits: line.amountMinorUnits,
                  currency: line.currency,
                  remittanceInformation: line.remittanceInformation,
                })),
              })
            }
          >
            {t("paymentActions.reconcile")}
          </button>
        )}
      </div>
      {pendingApprovalId && (
        <div style={{ marginTop: 16 }}>
          <div className="form-row">
            <input
              value={reason}
              placeholder={t("paymentActions.reason")}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="form-actions">
            <button
              type="button"
              disabled={busy || reason.trim().length < 3}
              onClick={() =>
                call(`/api/v1/payment-approvals/${pendingApprovalId}/decision`, {
                  decision: "approved",
                  reason,
                })
              }
            >
              {t("paymentActions.approve")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy || reason.trim().length < 3}
              onClick={() =>
                call(`/api/v1/payment-approvals/${pendingApprovalId}/decision`, {
                  decision: "rejected",
                  reason,
                })
              }
            >
              {t("paymentActions.reject")}
            </button>
          </div>
        </div>
      )}
      {fileContent && <pre className="draft-body">{fileContent}</pre>}
    </section>
  );
}
