import { getSupplierChangeAuditEvents } from "@invoice/services";
import { pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return getSupplierChangeAuditEvents(context.services, context.principal, pathId(id));
});
