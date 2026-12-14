import { badRequestError } from "@invoice/domain";
import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";
import { assignCase } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ assigneeId?: string }>(request);
  if (!body.assigneeId) {
    throw badRequestError("error.assignment.assigneeRequired", {}, {}, context.locale);
  }
  return assignCase(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    assigneeId: body.assigneeId,
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
