import { exportPaymentProposal } from "@invoice/services";
import { idempotencyKey, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  return exportPaymentProposal(context.services, {
    principal: context.principal,
    proposalId: pathId(id),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
