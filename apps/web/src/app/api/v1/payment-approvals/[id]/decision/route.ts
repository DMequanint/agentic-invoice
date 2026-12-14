import { badRequestError, type PaymentApprovalDecision } from "@invoice/domain";
import { decidePaymentApproval } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ decision?: string; reason?: string }>(request);
  if (!body.decision) {
    throw badRequestError("error.approval.decisionRequired", {}, {}, context.locale);
  }
  return decidePaymentApproval(context.services, {
    principal: context.principal,
    approvalId: pathId(id),
    decision: body.decision as PaymentApprovalDecision,
    reason: body.reason ?? "",
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
