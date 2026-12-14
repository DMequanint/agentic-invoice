import { proposeSupplierChangeApproval } from "@invoice/services";
import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ reason?: string; overrideVerification?: boolean }>(request);
  return proposeSupplierChangeApproval(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    expectedVersion: expectedVersion(request),
    reason: body.reason ?? "",
    overrideVerification: body.overrideVerification,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
