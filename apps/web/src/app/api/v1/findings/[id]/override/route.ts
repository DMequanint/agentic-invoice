import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";
import { overrideFinding } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ reason?: string }>(request);
  return overrideFinding(context.services, {
    principal: context.principal,
    caseId: pathId((await params).id),
    findingId: pathId(id),
    reason: body.reason ?? "",
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
