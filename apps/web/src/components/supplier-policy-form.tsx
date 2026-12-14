"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ROLES } from "@invoice/domain";
import { useLocale } from "@/components/locale-provider";
import type { UIKey } from "@/lib/locale-messages";

interface PolicyView {
  policyVersion: string;
  approverRole: string;
  requireSeparateVerifier: boolean;
  requireSeparateApprover: boolean;
  requireConfirmedVerification: boolean;
  allowApprovalOverride: boolean;
  approvalExpiresAfterMinutes: number;
}

type ToggleField =
  | "requireSeparateVerifier"
  | "requireSeparateApprover"
  | "requireConfirmedVerification"
  | "allowApprovalOverride";

const TOGGLES: Array<{ field: ToggleField; label: UIKey }> = [
  { field: "requireSeparateVerifier", label: "supplierPolicy.requireSeparateVerifier" },
  { field: "requireSeparateApprover", label: "supplierPolicy.requireSeparateApprover" },
  { field: "requireConfirmedVerification", label: "supplierPolicy.requireConfirmedVerification" },
  { field: "allowApprovalOverride", label: "supplierPolicy.allowApprovalOverride" },
];

export function SupplierPolicyForm({ policy }: { policy: PolicyView }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const [form, setForm] = useState(policy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/v1/supplier-change-policy", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          "x-locale": locale,
        },
        body: JSON.stringify({
          approverRole: form.approverRole,
          requireSeparateVerifier: form.requireSeparateVerifier,
          requireSeparateApprover: form.requireSeparateApprover,
          requireConfirmedVerification: form.requireConfirmedVerification,
          allowApprovalOverride: form.allowApprovalOverride,
          approvalExpiresAfterMinutes: form.approvalExpiresAfterMinutes,
        }),
      });
      const json = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) throw new Error(json.error?.message ?? t("supplierPolicy.failed"));
      setSaved(true);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{t("supplierPolicy.title")}</h2>
      <p className="small muted">{t("supplierPolicy.version", { version: form.policyVersion })}</p>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {saved && (
        <div className="success-box" role="status">
          {t("supplierPolicy.saved")}
        </div>
      )}
      <div className="form-row">
        <select
          value={form.approverRole}
          onChange={(event) => setForm({ ...form, approverRole: event.target.value })}
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t("supplierPolicy.approverRole")}: {role}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          max={1440}
          placeholder={t("supplierPolicy.approvalExpiresAfterMinutes")}
          value={form.approvalExpiresAfterMinutes}
          onChange={(event) =>
            setForm({ ...form, approvalExpiresAfterMinutes: Number(event.target.value) })
          }
        />
      </div>
      {TOGGLES.map(({ field, label }) => (
        <label key={field} className="small" style={{ display: "block", marginBottom: 4 }}>
          <input
            type="checkbox"
            checked={Boolean(form[field])}
            onChange={(event) => setForm({ ...form, [field]: event.target.checked })}
          />{" "}
          {t(label)}
        </label>
      ))}
      <button type="button" disabled={busy} onClick={save}>
        {t("supplierPolicy.save")}
      </button>
    </section>
  );
}
