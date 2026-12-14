import { UploadForm } from "@/components/upload-form";
import { pagePrincipal } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  await pagePrincipal();
  return <UploadForm />;
}
