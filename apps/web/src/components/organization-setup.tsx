"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

export function OrganizationSetup() {
  const router = useRouter();
  const { t } = useLocale();
  const { data: organizations, refetch } = authClient.useListOrganizations();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.organization.create({ name, slug });
      if (result.error) {
        setError(result.error.message ?? t("org.createFailed"));
        return;
      }
      if (result.data?.id) {
        await authClient.organization.setActive({ organizationId: result.data.id });
      }
      await refetch();
      router.replace("/cases");
      router.refresh();
    } catch {
      setError(t("org.createFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function onActivate(organizationId: string) {
    setError(null);
    const result = await authClient.organization.setActive({ organizationId });
    if (result.error) {
      setError(result.error.message ?? t("org.activateFailed"));
      return;
    }
    router.replace("/cases");
    router.refresh();
  }

  return (
    <>
      <h1>{t("org.title")}</h1>
      <p className="subtitle">{t("org.subtitle")}</p>

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      {organizations && organizations.length > 0 && (
        <section className="card">
          <h2>{t("org.existing")}</h2>
          <ul className="timeline">
            {organizations.map((organization) => (
              <li key={organization.id}>
                <strong>{organization.name}</strong> · {organization.slug}
                <button
                  type="button"
                  className="secondary"
                  style={{ marginLeft: 12 }}
                  onClick={() => onActivate(organization.id)}
                >
                  {t("org.activate")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className="card" onSubmit={onCreate}>
        <h2>{t("org.new")}</h2>
        <div className="form-row">
          <label htmlFor="org-name">{t("org.name")}</label>
          <input
            id="org-name"
            type="text"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="form-row">
          <label htmlFor="org-slug">{t("org.slug")}</label>
          <input
            id="org-slug"
            type="text"
            pattern="[a-z0-9-]+"
            required
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
          />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={busy}>
            {busy ? t("org.creating") : t("org.create")}
          </button>
        </div>
      </form>
    </>
  );
}
