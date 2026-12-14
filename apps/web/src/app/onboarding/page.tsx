import { pagePrincipal } from "@/lib/auth";
import { OrganizationSetup } from "@/components/organization-setup";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  await pagePrincipal();
  return <OrganizationSetup />;
}
