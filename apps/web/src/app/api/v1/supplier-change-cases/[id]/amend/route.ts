import type { CreateSupplierChangeCaseInput } from "@invoice/domain";
import { amendSupplierChangeFields } from "@invoice/services";
import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<CreateSupplierChangeCaseInput>(request);
  return amendSupplierChangeFields(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    expectedVersion: expectedVersion(request),
    request: body,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
