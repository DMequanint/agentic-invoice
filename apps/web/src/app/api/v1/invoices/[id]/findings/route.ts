import { pathId, route } from "@/lib/api";
import { getServiceContext } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return getServiceContext().repos.findings.findByInvoiceId(context.principal.tenantId, pathId(id));
});
