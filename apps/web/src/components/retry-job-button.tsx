"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale } from "@/components/locale-provider";

export function RetryJobButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/operations/jobs/${jobId}/retry`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID(), "x-locale": locale },
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(json?.error?.message ?? t("operations.retryFailed"));
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("operations.retryFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" disabled={busy} onClick={retry}>
        {busy ? t("operations.retrying") : t("operations.retry")}
      </button>
      {error && (
        <span className="small" style={{ color: "var(--error)", marginLeft: 8 }} role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
