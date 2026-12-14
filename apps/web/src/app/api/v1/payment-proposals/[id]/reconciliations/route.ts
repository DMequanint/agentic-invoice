import { reconcilePaymentProposal } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<Record<string, unknown>>(request);
  return reconcilePaymentProposal(context.services, {
    principal: context.principal,
    proposalId: pathId(id),
    request: body,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
