import { expectedVersion, idempotencyKey, pathId, route } from "@/lib/api";
import { reopenCase } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  return reopenCase(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
