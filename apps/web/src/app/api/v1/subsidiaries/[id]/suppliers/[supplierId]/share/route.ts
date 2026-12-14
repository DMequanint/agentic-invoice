import { shareSupplierWithGroup } from "@invoice/services";
import { idempotencyKey, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string; supplierId: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id, supplierId } = await params;
  return shareSupplierWithGroup(context.services, {
    principal: context.principal,
    subsidiaryId: pathId(id),
    supplierId: pathId(supplierId),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
