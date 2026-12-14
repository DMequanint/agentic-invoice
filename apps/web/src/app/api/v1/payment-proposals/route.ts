import { createPaymentProposal, listPaymentProposals } from "@invoice/services";
import { idempotencyKey, jsonBody, route } from "@/lib/api";

export const GET = route(async (context) =>
  listPaymentProposals(context.services, context.principal),
);

export const POST = route(async (context, request) => {
  const body = await jsonBody<Record<string, unknown>>(request);
  return createPaymentProposal(context.services, {
    principal: context.principal,
    request: body,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
