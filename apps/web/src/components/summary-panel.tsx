"use client";

import { useState } from "react";
import { getSuggestedActionLabels } from "@invoice/ai";
import { useLocale } from "@/components/locale-provider";

interface SummaryOutput {
  summary: string;
  suggestedAction: string;
  confidence: "low" | "medium" | "high";
  rationaleRefs: string[];
}

interface SummaryState {
  status: "ok" | "unavailable";
  output: SummaryOutput | null;
  reason: string | null;
  provider: string;
  model: string;
  promptVersion: string;
  inputRefs: string[];
}

export function SummaryPanel({
  caseId,
  initial,
}: {
  caseId: string;
  initial: SummaryState | null;
}) {
  const { locale, t } = useLocale();
  const [summary, setSummary] = useState<SummaryState | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = getSuggestedActionLabels(locale) as Record<string, string>;

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/cases/${caseId}/summary`, {
        method: "POST",
        headers: { "x-locale": locale },
      });
      const json = (await response.json()) as SummaryState & { error?: { message?: string } };
      if (!response.ok) throw new Error(json.error?.message ?? t("summary.generateFailed"));
      setSummary(json);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{t("summary.title")}</h2>
      <div className="notice">{t("summary.notice")}</div>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {summary?.status === "ok" && summary.output ? (
        <>
          <p>{summary.output.summary}</p>
          <p className="small muted">
            {t("summary.recommendation")}:{" "}
            {labels[summary.output.suggestedAction] ?? summary.output.suggestedAction} ·{" "}
            {t("summary.confidence")}: {summary.output.confidence}
          </p>
          {summary.output.rationaleRefs.length > 0 && (
            <p className="small">
              {t("summary.evidence")}:{" "}
              {summary.output.rationaleRefs.map((ref) => (
                <span className="evidence" key={ref}>
                  {ref}{" "}
                </span>
              ))}
            </p>
          )}
          <p className="small muted">
            {t("summary.provider")}: {summary.provider} / {summary.model}, {t("common.version")}{" "}
            {summary.promptVersion}
          </p>
        </>
      ) : summary?.status === "unavailable" ? (
        <div className="error-box" role="alert">
          {t("summary.unavailable", { reason: summary.reason ?? t("summary.unavailableUnknown") })}
        </div>
      ) : (
        <p className="muted">{t("summary.empty")}</p>
      )}
      <button type="button" className="secondary" onClick={generate} disabled={busy}>
        {busy ? t("summary.generating") : summary ? t("summary.regenerate") : t("summary.generate")}
      </button>
    </section>
  );
}
