import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";
import { resolveCase } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ resolutionCode?: string; reason?: string }>(request);
  return resolveCase(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    resolutionCode: body.resolutionCode ?? "accepted_with_reason",
    reason: body.reason ?? "",
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
