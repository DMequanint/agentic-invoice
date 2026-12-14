"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

export default function SignUpPage() {
  const router = useRouter();
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signUp.email({ name, email, password });
      if (result.error) {
        setError(result.error.message ?? t("auth.signUp.failed"));
        return;
      }
      router.replace("/onboarding");
      router.refresh();
    } catch {
      setError(t("auth.signUp.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>{t("auth.signUp.title")}</h1>
        <p className="subtitle">{t("auth.signUp.subtitle")}</p>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="form-row">
          <label htmlFor="sign-up-name">{t("auth.signUp.name")}</label>
          <input
            id="sign-up-name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="form-row">
          <label htmlFor="sign-up-email">{t("auth.signUp.email")}</label>
          <input
            id="sign-up-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="form-row">
          <label htmlFor="sign-up-password">{t("auth.signUp.password")}</label>
          <input
            id="sign-up-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={busy}>
            {busy ? t("auth.signUp.submitting") : t("auth.signUp.submit")}
          </button>
          <Link href="/sign-in" className="small">
            {t("auth.signUp.hasAccount")}
          </Link>
        </div>
      </form>
    </div>
  );
}
