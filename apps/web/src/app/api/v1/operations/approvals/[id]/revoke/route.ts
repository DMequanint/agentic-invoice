import { revokeApproval } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ reason?: string }>(request);
  return revokeApproval(context.services, {
    principal: context.principal,
    approvalId: pathId(id),
    reason: body.reason ?? "",
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
