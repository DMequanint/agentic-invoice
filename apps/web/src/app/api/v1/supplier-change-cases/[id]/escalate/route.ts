import { escalateSupplierChangeCase } from "@invoice/services";
import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ reason?: string }>(request);
  return escalateSupplierChangeCase(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    expectedVersion: expectedVersion(request),
    reason: body.reason,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
