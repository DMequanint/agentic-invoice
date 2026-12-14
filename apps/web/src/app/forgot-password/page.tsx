"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

export default function ForgotPasswordPage() {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      });
      if (result.error) {
        setError(result.error.message ?? t("auth.forgot.failed"));
        return;
      }
      setSent(true);
    } catch {
      setError(t("auth.forgot.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>{t("auth.forgot.title")}</h1>
        <p className="subtitle">{t("auth.forgot.subtitle")}</p>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        {sent ? (
          <div className="success-box" role="status">
            {t("auth.forgot.sent")}
          </div>
        ) : (
          <>
            <div className="form-row">
              <label htmlFor="forgot-email">{t("auth.forgot.email")}</label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="form-actions">
              <button type="submit" disabled={busy}>
                {busy ? t("auth.forgot.submitting") : t("auth.forgot.submit")}
              </button>
            </div>
          </>
        )}
        <Link href="/sign-in" className="small">
          {t("auth.forgot.backToSignIn")}
        </Link>
      </form>
    </div>
  );
}
