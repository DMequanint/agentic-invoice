import { invoiceRecordToJson, notFoundError } from "@invoice/domain";
import { pathId, route } from "@/lib/api";
import { getServiceContext } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  const record = getServiceContext().repos.invoices.findById(
    context.principal.tenantId,
    pathId(id),
  );
  if (!record) throw notFoundError("error.invoice.notFound", {}, {}, context.locale);
  return invoiceRecordToJson(record);
});
