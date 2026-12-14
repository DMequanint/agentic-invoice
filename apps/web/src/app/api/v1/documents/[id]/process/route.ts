import { pathId, route } from "@/lib/api";
import { processDocument } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return await processDocument(context.services, context.principal.tenantId, pathId(id));
});
