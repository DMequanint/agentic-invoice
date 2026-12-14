import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";
import { addComment } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ body?: string }>(request);
  return addComment(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    body: body.body ?? "",
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
