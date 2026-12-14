"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useLocale } from "@/components/locale-provider";

interface UploadResult {
  document: { id: string; originalFilename: string; contentHash: string; processingStatus: string };
  jobId: string;
  replayed: boolean;
}

export function UploadForm() {
  const { locale, t } = useLocale();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/v1/documents", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID(), "x-locale": locale },
        body,
      });
      const json = (await response.json()) as UploadResult & {
        error?: { message?: string };
      };
      if (!response.ok) throw new Error(json.error?.message ?? t("upload.failed"));
      const processed = await fetch(`/api/v1/documents/${json.document.id}/process`, {
        method: "POST",
        headers: { "x-locale": locale },
      });
      if (!processed.ok) {
        const processJson = (await processed.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(processJson?.error?.message ?? t("upload.processingFailed"));
      }
      setResult(json);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>{t("upload.title")}</h1>
      <p className="subtitle">{t("upload.subtitle")}</p>

      <div className="notice">{t("upload.notice")}</div>

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {result && (
        <div className="success-box" role="status">
          {t("upload.success", {
            filename: result.document.originalFilename,
            suffix: result.replayed ? t("upload.alreadyKnown") : "",
          })}{" "}
          <Link href="/cases">{t("upload.toCases")}</Link>
          <div className="small muted">
            {t("upload.sha256")}: <span className="evidence">{result.document.contentHash}</span>
          </div>
        </div>
      )}

      <form className="card" onSubmit={onSubmit}>
        <div className="form-row">
          <label htmlFor="invoice-file">{t("upload.fileLabel")}</label>
          <input
            id="invoice-file"
            type="file"
            accept=".xml,application/xml,text/xml"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={!file || busy}>
            {busy ? t("upload.processing") : t("upload.submit")}
          </button>
          <Link href="/cases" className="small">
            {t("upload.cancel")}
          </Link>
        </div>
      </form>
    </>
  );
}
