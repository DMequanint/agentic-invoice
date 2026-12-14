"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

function ResetPasswordForm() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const linkError = searchParams.get("error");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setError(t("auth.reset.mismatch"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setError(result.error.message ?? t("auth.reset.failed"));
        return;
      }
      setDone(true);
    } catch {
      setError(t("auth.reset.failed"));
    } finally {
      setBusy(false);
    }
  }

  const invalidLink = !token || Boolean(linkError);

  return (
    <form className="card auth-card" onSubmit={onSubmit}>
      <h1>{t("auth.reset.title")}</h1>
      <p className="subtitle">{t("auth.reset.subtitle")}</p>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {invalidLink ? (
        <div className="error-box" role="alert">
          {t("auth.reset.missingToken")}
        </div>
      ) : done ? (
        <div className="success-box" role="status">
          {t("auth.reset.success")}
        </div>
      ) : (
        <>
          <div className="form-row">
            <label htmlFor="reset-password">{t("auth.reset.password")}</label>
            <input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label htmlFor="reset-confirm">{t("auth.reset.confirm")}</label>
            <input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </div>
          <div className="form-actions">
            <button type="submit" disabled={busy}>
              {busy ? t("auth.reset.submitting") : t("auth.reset.submit")}
            </button>
          </div>
        </>
      )}
      <Link href="/sign-in" className="small">
        {t("auth.forgot.backToSignIn")}
      </Link>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="auth-page">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
