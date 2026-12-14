"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/components/locale-provider";

export function AuthControls() {
  const router = useRouter();
  const { t } = useLocale();
  const { data: session, isPending } = authClient.useSession();

  async function onSignOut() {
    await authClient.signOut();
    router.replace("/sign-in");
    router.refresh();
  }

  if (isPending) {
    return <span className="small muted">{t("nav.sessionPending")}</span>;
  }

  if (!session) {
    return (
      <>
        <Link href="/sign-in">{t("nav.signIn")}</Link>
        <Link href="/sign-up">{t("nav.signUp")}</Link>
      </>
    );
  }

  return (
    <>
      <Link href="/onboarding">{t("nav.organization")}</Link>
      <span className="small muted">{session.user.email}</span>
      <button type="button" className="secondary" onClick={onSignOut}>
        {t("nav.signOut")}
      </button>
    </>
  );
}
