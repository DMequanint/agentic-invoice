"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

export default function SignInPage() {
  const router = useRouter();
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(
          result.error.code === "EMAIL_NOT_VERIFIED"
            ? t("auth.signIn.emailNotVerified")
            : (result.error.message ?? t("auth.signIn.failed")),
        );
        return;
      }
      router.replace("/cases");
      router.refresh();
    } catch {
      setError(t("auth.signIn.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>{t("auth.signIn.title")}</h1>
        <p className="subtitle">{t("auth.signIn.subtitle")}</p>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="form-row">
          <label htmlFor="sign-in-email">{t("auth.signIn.email")}</label>
          <input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="form-row">
          <label htmlFor="sign-in-password">{t("auth.signIn.password")}</label>
          <input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={busy}>
            {busy ? t("auth.signIn.submitting") : t("auth.signIn.submit")}
          </button>
          <Link href="/sign-up" className="small">
            {t("auth.signIn.noAccount")}
          </Link>
          <Link href="/forgot-password" className="small">
            {t("auth.signIn.forgotPassword")}
          </Link>
        </div>
      </form>
    </div>
  );
}
