import { applySupplierChange } from "@invoice/services";
import { idempotencyKey, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return applySupplierChange(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(_request),
  });
}, 201);
