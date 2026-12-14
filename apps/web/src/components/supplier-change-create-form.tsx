"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SUPPLIER_FIELDS, getLabels } from "@invoice/domain";
import { useLocale } from "@/components/locale-provider";

interface SupplierOption {
  id: string;
  name: string;
}

interface FieldRow {
  fieldName: string;
  proposedValue: string;
  sourceDocumentRef: string;
}

const emptyRow = (): FieldRow => ({
  fieldName: "bankAccountIban",
  proposedValue: "",
  sourceDocumentRef: "",
});

export function SupplierChangeCreateForm({ suppliers }: { suppliers: SupplierOption[] }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const labels = getLabels(locale);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<FieldRow[]>([emptyRow()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateRow(index: number, patch: Partial<FieldRow>) {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/supplier-change-cases", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          "x-locale": locale,
        },
        body: JSON.stringify({
          supplierId: supplierId || undefined,
          requestSource: "manual",
          reason,
          fields: rows
            .filter((row) => row.proposedValue.trim())
            .map((row) => ({
              fieldName: row.fieldName,
              proposedValue: row.proposedValue,
              sourceDocumentRef: row.sourceDocumentRef.trim() || undefined,
            })),
        }),
      });
      const json = (await response.json()) as { id?: string; error?: { message?: string } };
      if (!response.ok || !json.id) {
        throw new Error(json.error?.message ?? t("supplierChangeForm.failed"));
      }
      router.push(`/supplier-changes/${json.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{t("supplierChangeForm.title")}</h2>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      <div className="form-row">
        <select
          aria-label={t("supplierChangeForm.supplier")}
          value={supplierId}
          onChange={(event) => setSupplierId(event.target.value)}
        >
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.name}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <textarea
          aria-label={t("supplierChangeForm.reason")}
          rows={2}
          value={reason}
          placeholder={t("supplierChangeForm.reason")}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      {rows.map((row, index) => (
        <div className="form-row" key={index}>
          <select
            value={row.fieldName}
            onChange={(event) => updateRow(index, { fieldName: event.target.value })}
          >
            {SUPPLIER_FIELDS.map((field) => (
              <option key={field} value={field}>
                {labels.supplierField[field]}
              </option>
            ))}
          </select>
          <input
            value={row.proposedValue}
            placeholder={t("supplierChangeForm.proposedValue")}
            onChange={(event) => updateRow(index, { proposedValue: event.target.value })}
          />
          <input
            value={row.sourceDocumentRef}
            placeholder={t("supplierChangeForm.sourceRef")}
            onChange={(event) => updateRow(index, { sourceDocumentRef: event.target.value })}
          />
          {rows.length > 1 && (
            <button
              type="button"
              className="secondary"
              onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
            >
              {t("supplierChangeForm.removeField")}
            </button>
          )}
        </div>
      ))}
      <div className="form-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => setRows((c) => [...c, emptyRow()])}
        >
          {t("supplierChangeForm.addField")}
        </button>
        <button
          type="button"
          disabled={
            busy ||
            !supplierId ||
            reason.trim().length < 3 ||
            rows.every((row) => !row.proposedValue.trim())
          }
          onClick={submit}
        >
          {t("supplierChangeForm.submit")}
        </button>
      </div>
    </section>
  );
}
