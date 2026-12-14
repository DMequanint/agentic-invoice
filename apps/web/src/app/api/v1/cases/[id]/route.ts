import { invoiceRecordToJson } from "@invoice/domain";
import { pathId, route } from "@/lib/api";
import { getCaseDetail } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  const detail = getCaseDetail(context.services, context.principal.tenantId, pathId(id));
  return {
    ...detail,
    invoice: detail.invoice ? invoiceRecordToJson(detail.invoice) : null,
  };
});
