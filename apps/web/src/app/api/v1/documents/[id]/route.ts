import { notFoundError } from "@invoice/domain";
import { pathId, route } from "@/lib/api";
import { getDocument } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  const document = getDocument(context.services, context.principal.tenantId, pathId(id));
  if (!document) throw notFoundError("error.document.notFound", {}, {}, context.locale);
  return document;
});
